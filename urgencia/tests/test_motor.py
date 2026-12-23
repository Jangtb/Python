import importlib.util
import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path

from urgencia.motor import Motor, leer_eventos, leer_fecha, leer_tiempos, reproducir

from .comun import DIA, en_espera, ev, ids

RAIZ = Path(__file__).parent.parent


def alertas(motor, tipo):
    return [(a["momento"][11:16], a["paciente_id"]) for a in motor.alertas if a["tipo"] == tipo]


class Eventos(unittest.TestCase):
    def test_transiciones_invalidas(self):
        previos = [ev("1", "P", "llegada", "10:00"), ev("2", "P", "triage", "10:01", 3),
                   ev("3", "P", "inicio_atencion", "10:02", box="B"), ev("4", "P", "alta", "10:03")]
        validos = ["llegada", "triage", "inicio_atencion", "alta", None]
        for n in range(5):
            for tipo in ("llegada", "triage", "inicio_atencion", "alta", "hospitalizacion"):
                motor = Motor()
                for e in previos[:n]:
                    motor.procesar(e)
                r = motor.procesar(ev("x", "P", tipo, "10:10", 3, "B"))
                esperado = tipo == validos[n] or n == 3 and tipo == "hospitalizacion"
                self.assertEqual(r["resultado"] == "aceptado", esperado, (n, tipo))

    def test_eventos_malformados(self):
        motor = Motor()
        motor.procesar(ev("0", "P", "llegada", "10:00"))
        malos = [None, [], {}, {"event_id": 7}, ev("a", "", "llegada", "10:00"),
                 ev("b", "P", "otro", "10:00"), {**ev("c", "Z", "llegada", "10:00"), "tipo": []},
                 {**ev("d", "Z", "llegada", "10:00"), "fecha_hora": "ayer"},
                 *[ev(f"cat{c}", "P", "triage", "10:01", c) for c in (0, 6, None, True, "C9", 2.5)]]
        for malo in malos:
            self.assertEqual(motor.procesar(malo)["resultado"], "rechazado", malo)
        self.assertEqual(len(motor.rechazos), len(malos))
        motor.procesar(ev("ok", "P", "triage", "10:01", "C2"))
        self.assertEqual(motor.procesar(ev("sb", "P", "inicio_atencion", "10:02"))["resultado"],
                         "rechazado")

    def test_fecha_que_retrocede_y_fecha_futura(self):
        motor = en_espera(("P", 3, "10:00"))
        self.assertIn("anterior", motor.procesar(
            ev("x", "P", "inicio_atencion", "09:59", box="B"))["motivo"])
        self.assertIn("futuro", motor.procesar(
            ev("y", "P", "inicio_atencion", "12:00", box="B"), ahora=DIA + "11:00:00")["motivo"])

    def test_mismo_id_con_otro_contenido_se_informa(self):
        motor = Motor()
        motor.procesar(ev("1", "P", "llegada", "10:00"))
        self.assertTrue(motor.procesar(ev("1", "Q", "llegada", "10:00"))["contenido_distinto"])
        self.assertNotIn("Q", motor.pacientes)

    def test_zona_horaria(self):
        self.assertEqual(leer_fecha("2026-12-16T13:00:00Z"), leer_fecha(DIA + "10:00:00"))


class Tiempos(unittest.TestCase):
    def test_limites_estrictos(self):
        for categoria, objetivo, doble in ((3, "11:00", "12:00"), (4, "12:00", "14:00"),
                                           (5, "14:00", "18:00")):
            motor = en_espera(("P", categoria, "10:00"))
            self.assertFalse(motor.cola(f"{DIA}{objetivo}:00")[0]["excedido"])
            self.assertTrue(motor.cola(f"{DIA}{objetivo}:01")[0]["excedido"])
            self.assertEqual(motor.cola(f"{DIA}{doble}:00")[0]["categoria"], categoria)
            self.assertEqual(motor.cola(f"{DIA}{doble}:01")[0]["categoria"], categoria - 1)

    def test_sube_una_sola_vez_y_c2_no_sube(self):
        motor = en_espera(("P", 5, "00:00"), ("Q", 2, "00:00"))
        for hora in ("08:01", "12:00", "23:59"):
            motor.evaluar(f"{DIA}{hora}:00")
        self.assertEqual({f["paciente_id"]: f["categoria"] for f in motor.cola()},
                         {"P": 4, "Q": 2})
        self.assertEqual(list(motor.escalamientos), ["P"])

    def test_alerta_de_exceso_unica_aunque_ya_se_atienda(self):
        motor = en_espera(("P", 2, "10:00"))
        motor.procesar(ev("i", "P", "inicio_atencion", "10:30", box="B"))
        motor.evaluar(DIA + "12:00:00")
        self.assertEqual(alertas(motor, "tiempo_excedido"), [("10:10", "P")])

    def test_consultar_no_modifica(self):
        motor = en_espera(("P", 4, "07:00"))
        antes = motor.estado()
        motor.cola(DIA + "20:00:00")
        self.assertEqual(motor.estado(), antes)
        with self.assertRaises(ValueError):
            motor.cola(DIA + "06:00:00")

    def test_registro_no_depende_de_la_frecuencia_de_evaluacion(self):
        uno, varios = (en_espera(("P", 4, "07:00")) for _ in range(2))
        for minuto in range(60):
            varios.evaluar(f"{DIA}11:{minuto:02d}:00")
        uno.evaluar(DIA + "11:59:00")
        self.assertEqual(uno.estado(), varios.estado())


class Saturacion(unittest.TestCase):
    def test_umbral_y_una_por_hora(self):
        motor = en_espera(*[(f"P{n}", 3, "10:00") for n in range(4)])
        self.assertEqual(alertas(motor, "saturacion"), [])
        en_espera(("P4", 3, "10:10"), ("P5", 3, "10:20"), motor=motor)
        motor.evaluar(DIA + "11:09:00")
        self.assertEqual(alertas(motor, "saturacion"), [("10:10", None)])
        motor.evaluar(DIA + "11:10:00")
        self.assertEqual(alertas(motor, "saturacion"), [("10:10", None), ("11:10", None)])

    def test_escalados_cuentan_segun_configuracion(self):
        for modo, esperadas in (("vigente", 1), ("triage", 0)):
            motor = en_espera(("X", 4, "07:00"), *[(f"P{n}", 3, "11:00") for n in range(4)],
                              motor=Motor(saturacion_por=modo))
            motor.evaluar(DIA + "11:05:00")
            self.assertEqual(len(alertas(motor, "saturacion")), esperadas)


    def test_no_depende_de_la_frecuencia_de_evaluacion(self):
        personas = [("X", 4, "07:00"), *[(f"P{n}", 3, "10:50") for n in range(4)]]
        uno, varios = en_espera(*personas), en_espera(*personas)
        for hora in range(11, 14):
            for minuto in range(0, 60, 7):
                varios.evaluar(f"{DIA}{hora}:{minuto:02d}:00")
        for motor in (uno, varios):
            motor.evaluar(DIA + "14:00:00")
            # X pasa a C3 justo después de las 11:00; los P suben a C2 a las 12:50.
            self.assertEqual(alertas(motor, "saturacion"), [("11:00", None), ("12:00", None)])
        self.assertEqual(uno.estado(), varios.estado())


class Archivo(unittest.TestCase):
    def test_dia_sintetico(self):
        spec = importlib.util.spec_from_file_location("generar", RAIZ / "datos" / "generar.py")
        generar = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(generar)
        eventos, repetidos, fuera = generar.generar()
        self.assertEqual(list(leer_eventos(RAIZ / "datos/ejemplo/eventos.jsonl")), eventos)
        motor = reproducir(eventos)
        self.assertEqual(Counter(d["event_id"] for d in motor.duplicados), Counter(repetidos))
        self.assertEqual(Counter(r["event_id"] for r in motor.rechazos), Counter(fuera))
        vistos, unicos = set(), []
        for e in eventos:
            if e["event_id"] not in vistos and e["event_id"] not in fuera:
                unicos.append(e)
            vistos.add(e["event_id"])
        limpio = reproducir(unicos).estado()
        self.assertEqual({**motor.estado(), "rechazos": []}, limpio)

    def test_ejemplos_de_aceptacion(self):
        ejemplos = json.loads((RAIZ / "datos/ejemplo/ejemplos_aceptacion.json").read_text("utf-8"))

        def resumida(motor):
            return [{k: f[k] for k in ("paciente_id", "categoria", "escalado")}
                    for f in motor.cola()]
        caso = ejemplos["criterios_1_y_2"]
        motor = en_espera(*[(p["paciente_id"], p["categoria"], p["triage"][11:16])
                            for p in caso["personas"]])
        motor.evaluar(caso["ahora"])
        self.assertEqual(resumida(motor), caso["cola"])

        dia, eventos = ejemplos["dia_completo"], RAIZ / "datos/ejemplo/eventos.jsonl"
        motor = reproducir(leer_eventos(eventos), dia["hasta"])
        self.assertEqual(resumida(motor), dia["cola"])
        self.assertEqual(sorted(d["event_id"] for d in motor.duplicados), dia["duplicados"])
        self.assertEqual(sorted(r["event_id"] for r in motor.rechazos), dia["rechazos"])
        self.assertEqual([a["momento"] for a in reproducir(leer_eventos(eventos)).alertas
                          if a["tipo"] == "saturacion"], dia["alertas_saturacion"])

    def test_hasta(self):
        motor = reproducir([ev("1", "P", "llegada", "10:00"), ev("2", "P", "triage", "12:00", 3),
                            ev("3", "Q", "llegada", "12:01")], DIA + "12:00:00")
        self.assertEqual(ids(motor.cola()), ["P"])
        self.assertNotIn("Q", motor.pacientes)

    def test_formatos_de_tiempos(self):
        with tempfile.TemporaryDirectory() as d:
            ruta = Path(d) / "t.json"
            for datos in ({"C1": 0, "C2": 10, "C3": 60, "C4": 120, "C5": 240},
                          {"minutos": {"1": 0, "2": 10, "3": 60, "4": 120, "5": 240}}):
                ruta.write_text(json.dumps(datos))
                self.assertEqual(leer_tiempos(ruta), {1: 0, 2: 10, 3: 60, 4: 120, 5: 240})
            ruta.write_text('{"C1": 0}')
            with self.assertRaises(ValueError):
                leer_tiempos(ruta)
