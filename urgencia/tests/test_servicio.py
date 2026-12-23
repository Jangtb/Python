import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from urgencia.api import crear_servidor, rutas_camas, rutas_urgencia
from urgencia.camas import CamasSimuladas, ClienteCamas, Conector
from urgencia.demo import preparar
from urgencia.motor import Motor
from urgencia.servicio import Servicio

from .comun import CASO_11_05, en_espera, ev, ids


def servicio_con(motor, camas, diario=None, timeout=1):
    return Servicio(motor, Conector(camas, timeout=timeout, pausa=0), diario)


class Asignacion(unittest.TestCase):
    def test_concurrencia_no_repite_persona_ni_box(self):
        camas = CamasSimuladas(20, demora=(0, .02), semilla=1)
        motor = en_espera(*[(f"P{n:02d}", 3, "10:00") for n in range(20)])
        servicio = servicio_con(motor, camas)
        with ThreadPoolExecutor(20) as hilos:
            list(hilos.map(lambda _: servicio.asignar_siguiente(), range(20)))
        while any(p.estado == "pendiente_de_box" for p in motor.pacientes.values()):
            servicio.mantener()
        boxes = [p.box for p in motor.pacientes.values()]
        self.assertEqual(len(set(boxes)), 20)
        self.assertEqual(len(camas.historial), 20)

    def test_pendiente_recupera_el_mismo_box_y_alerta_una_vez(self):
        camas = CamasSimuladas(3, guion=["error_aplicado", "error", "error"] + ["error"] * 3)
        motor = en_espera(("P", 3, "10:00"))
        servicio = servicio_con(motor, camas)
        servicio.asignar_siguiente()
        servicio.mantener()  # vuelve a fallar
        camas.prob_falla, camas.demora = 0, (0, 0)
        servicio.mantener()
        self.assertEqual(motor.pacientes["P"].box, "BOX-1")
        self.assertEqual(camas.historial, [("P", "BOX-1")])
        self.assertEqual(len([a for a in motor.alertas if a["tipo"] == "pendiente_de_box"]), 1)

    def test_sin_boxes_no_reintenta_y_no_pierde_a_la_persona(self):
        camas = CamasSimuladas(0, guion=["ok"])
        motor = en_espera(("P", 3, "10:00"))
        self.assertIn("no hay boxes", servicio_con(motor, camas).asignar_siguiente()["motivo"])
        self.assertEqual((camas.llamadas, ids(motor.cola())), (1, ["P"]))

    def test_box_reservado_no_se_vuelve_a_pedir(self):
        camas = CamasSimuladas(3, demora=(0, 0), prob_falla=0)
        servicio = servicio_con(en_espera(("P", 3, "10:00")), camas)
        servicio.asignar_siguiente()
        self.assertIsNone(servicio.asignar_siguiente())

    def test_no_entrega_un_box_ocupado_por_evento(self):
        camas = CamasSimuladas(["B1", "B2"], demora=(0, 0), prob_falla=0)
        motor = en_espera(("P", 3, "10:00"), ("Q", 3, "10:01"))
        motor.procesar(ev("i", "P", "inicio_atencion", "10:02", box="B1"))
        self.assertEqual(servicio_con(motor, camas).asignar_siguiente()["box"], "B2")

    def test_si_camas_ofrece_un_box_ocupado_se_rechaza(self):
        class Terco:
            def asignar(self, *_):
                return "B1"
        motor = en_espera(("P", 3, "10:00"), ("Q", 3, "10:01"))
        motor.procesar(ev("i", "P", "inicio_atencion", "10:02", box="B1"))
        r = servicio_con(motor, Terco()).asignar_siguiente()
        self.assertEqual(r["resultado"], "pendiente_de_box")
        self.assertIsNone(motor.pacientes["Q"].box)
        self.assertEqual(list(motor.liberaciones), ["Q:box:1"])

    def test_atendida_durante_la_llamada_devuelve_el_box(self):
        motor = en_espera(("P", 3, "10:00"))

        class Lento(CamasSimuladas):
            def asignar(self, *a):
                motor.procesar(ev("i", "P", "inicio_atencion", "10:05", box="OTRO"))
                return super().asignar(*a)
        camas = Lento(3, demora=(0, 0), prob_falla=0)
        servicio = servicio_con(motor, camas)
        self.assertEqual(servicio.asignar_siguiente()["resultado"], "descartado")
        servicio.mantener()
        self.assertEqual((camas.por_clave, motor.liberaciones), ({}, {}))
        self.assertEqual(motor.pacientes["P"].box, "OTRO")

    def test_alta_libera_el_box_aunque_camas_falle_al_principio(self):
        camas = CamasSimuladas(1, guion=["ok", "error", "error", "error"],
                               demora=(0, 0), prob_falla=0)
        motor = en_espera(("P", 3, "10:00"))
        servicio = servicio_con(motor, camas)
        box = servicio.asignar_siguiente()["box"]
        servicio.procesar(ev("i", "P", "inicio_atencion", "10:05", box=box))
        servicio.procesar(ev("a", "P", "alta", "10:30"))
        servicio.mantener()
        self.assertEqual(len(motor.liberaciones), 1)
        servicio.mantener()
        self.assertEqual((camas.por_clave, motor.liberaciones), ({}, {}))

    def test_error_inesperado_no_bloquea_a_la_persona(self):
        class Roto:
            def asignar(self, *_):
                raise KeyError("x")
        motor = en_espera(("P", 3, "10:00"))
        servicio = servicio_con(motor, Roto())
        self.assertEqual(servicio.asignar_siguiente()["resultado"], "pendiente_de_box")
        self.assertFalse(motor.pacientes["P"].asignacion_en_curso)


class Diario(unittest.TestCase):
    def setUp(self):
        carpeta = tempfile.TemporaryDirectory()
        self.addCleanup(carpeta.cleanup)
        self.ruta = Path(carpeta.name) / "diario.jsonl"

    def abrir(self, camas):
        servicio = servicio_con(Motor(), camas, self.ruta)
        self.addCleanup(servicio._diario.close)
        return servicio

    def test_reinicio_conserva_todo(self):
        camas = CamasSimuladas(3, demora=(0, 0), prob_falla=0)
        s = self.abrir(camas)
        s.procesar(ev("1", "P", "llegada", "10:00"))
        s.procesar(ev("2", "P", "triage", "10:01", 4))
        s.procesar(ev("3", "P", "alta", "10:02"))
        s._aplicar("evaluar", ahora="2026-12-16T15:00:00")
        s.asignar_siguiente()
        with open(self.ruta, "ab") as f:
            f.write(b'["procesar", {"ev')  # caída a mitad de una escritura
        otro = self.abrir(camas)
        self.assertEqual(otro.motor.estado(), s.motor.estado())
        self.assertEqual(otro.procesar(ev("1", "P", "llegada", "10:00"))["resultado"], "duplicado")
        otro.procesar(ev("4", "Q", "llegada", "15:01"))
        self.assertIn("Q", self.abrir(camas).motor.pacientes)

    def test_caida_durante_la_asignacion_no_duplica(self):
        camas = CamasSimuladas(3, demora=(0, 0), prob_falla=0)
        s = self.abrir(camas)
        s.procesar(ev("1", "P", "llegada", "10:00"))
        s.procesar(ev("2", "P", "triage", "10:01", 4))
        pedido = s._aplicar("iniciar_asignacion", paciente_id="P")
        camas.asignar(**pedido)  # camas asignó, pero el servicio murió antes de anotarlo
        self.assertEqual(self.abrir(camas).asignar_siguiente()["box"], "BOX-1")
        self.assertEqual(camas.historial, [("P", "BOX-1")])


class HTTP(unittest.TestCase):
    def levantar(self, rutas):
        servidor = crear_servidor(rutas)
        threading.Thread(target=servidor.serve_forever, daemon=True).start()
        self.addCleanup(servidor.server_close)
        self.addCleanup(servidor.shutdown)
        return f"http://127.0.0.1:{servidor.server_port}"

    def pedir(self, url, datos=None, tipo="application/json"):
        cuerpo = datos if datos is None or isinstance(datos, bytes) else json.dumps(datos).encode()
        try:
            with urllib.request.urlopen(urllib.request.Request(
                    url, cuerpo, {"Content-Type": tipo})) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            with e:
                return e.code, json.load(e)

    def test_flujo_completo(self):
        camas = CamasSimuladas(3, demora=(0, 0), prob_falla=0,
                               guion=["error_aplicado", ("ok", .5), "ok"])
        url_camas = self.levantar(rutas_camas(camas))
        servicio = servicio_con(Motor(), ClienteCamas(url_camas), timeout=.2)
        url = self.levantar(rutas_urgencia(servicio))
        for pid, categoria, hora in sorted(CASO_11_05, key=lambda c: c[2]):
            lote = [ev(pid + "l", pid, "llegada", hora), ev(pid + "t", pid, "triage", hora, categoria)]
            cuerpo = b"\n".join(json.dumps(e).encode() for e in lote)
            self.assertEqual(self.pedir(url + "/eventos", cuerpo, "application/x-ndjson")[0], 200)
        cola = self.pedir(url + "/cola?ahora=2026-12-16T11:05:00")[1]
        self.assertEqual(ids(cola), ["PAC-103", "PAC-104", "PAC-101", "PAC-102"])
        self.assertEqual(self.pedir(url + "/asignaciones", b""),
                         (200, {"resultado": "asignado", "paciente_id": "PAC-103", "box": "BOX-1"}))
        self.assertEqual(len(camas.historial), 1)
        self.assertEqual(self.pedir(url + "/siguiente")[1]["paciente_id"], "PAC-101")
        self.assertEqual(self.pedir(url + "/eventos", ev("z", "PAC-101", "alta", "11:00"))[0], 422)
        self.assertEqual(len(self.pedir(url + "/rechazos")[1]), 1)
        self.assertEqual(self.pedir(url + "/pacientes/PAC-103")[1]["estado"], "box_asignado")
        self.assertEqual(self.pedir(url + "/eventos", b"{mal")[0], 400)
        self.assertEqual(self.pedir(url + "/cola?ahora=ayer")[0], 400)
        self.assertEqual(self.pedir(url + "/nada")[0], 404)

    def test_camas_apagado(self):
        servicio = servicio_con(en_espera(("P", 3, "10:00")), ClienteCamas("http://127.0.0.1:1"))
        url = self.levantar(rutas_urgencia(servicio))
        codigo, r = self.pedir(url + "/asignaciones", b"")
        self.assertEqual((codigo, r["resultado"]), (202, "pendiente_de_box"))

    def test_contrato_http_sin_boxes_y_clave_obligatoria(self):
        url = self.levantar(rutas_camas(CamasSimuladas(0, demora=(0, 0), prob_falla=0)))
        self.assertEqual(self.pedir(url + "/asignar", {"paciente_id": "P"})[0], 400)
        motor = en_espera(("P", 3, "10:00"))
        self.assertIn("no hay boxes",
                      servicio_con(motor, ClienteCamas(url)).asignar_siguiente()["motivo"])

    def test_contrato_oficial_de_camas(self):
        camas = CamasSimuladas(3, demora=(0, 0), prob_falla=0, guion=["error"])
        url = self.levantar(rutas_camas(camas))
        pedido = {"paciente_id": "PAC-201", "clave": "k"}
        self.assertEqual(self.pedir(url + "/asignar", pedido)[0], 503)
        for _ in range(2):
            self.assertEqual(self.pedir(url + "/asignar", pedido),
                             (200, {"paciente_id": "PAC-201", "box": "BOX-1"}))
        self.assertEqual(self.pedir(url + "/estado")[1]["asignaciones"],
                         [{"paciente_id": "PAC-201", "box": "BOX-1"}])


class Simulador(unittest.TestCase):
    def test_frecuencia_de_fallas_y_demoras(self):
        camas = CamasSimuladas(1, semilla=7)
        muestras = [camas._resultado() for _ in range(20000)]
        fallas = sum(r != "ok" for r, _ in muestras) / len(muestras)
        self.assertAlmostEqual(fallas, .2, delta=.01)
        self.assertTrue(all(0 <= d <= 6 for _, d in muestras))
        self.assertAlmostEqual(sum(d for _, d in muestras) / len(muestras), 3, delta=.05)


class Demo(unittest.TestCase):
    def test_dia_simulado_es_coherente(self):
        sim = preparar(escala=0)
        sim.camas.prob_falla = .5
        while sim.ahora < sim.fin:
            sim.paso()
            sim.camas.caido = sim.ahora.hour == 14
            sim.servicio.mantener()
            sim.asignar()
            boxes = [b["box"] for b in sim.servicio.resumen()["boxes"]]
            self.assertEqual(len(boxes), len(set(boxes)))
        self.assertGreater(sim.servicio.motor.resumen()["por_estado"]["alta"], 20)
        self.assertNotIn("conflicto_box", {a["tipo"] for a in sim.servicio.motor.alertas})
        self.assertEqual(sim.controlar({"accion": "repetir_evento"})["resultado"]["resultado"],
                         "duplicado")
        self.assertEqual(sim.controlar({"accion": "alta_sin_triage"})["resultado"]["resultado"],
                         "rechazado")
