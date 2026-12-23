"""Un test por criterio de aceptación."""
import unittest

from urgencia.camas import CamasSimuladas, Conector
from urgencia.motor import PENDIENTE_BOX, Motor
from urgencia.servicio import Servicio

from .comun import CASO_11_05, DIA, en_espera, ev, ids


class CriteriosDeAceptacion(unittest.TestCase):
    def test_ca1_orden_de_la_cola(self):
        motor = en_espera(*CASO_11_05)
        self.assertEqual(ids(motor.cola(DIA + "11:05:00")),
                         ["PAC-103", "PAC-104", "PAC-101", "PAC-102"])

    def test_ca2_escalamiento_con_motivo(self):
        motor = en_espera(*CASO_11_05)
        motor.evaluar(DIA + "11:05:00")
        fila = motor.cola()[1]
        self.assertEqual((fila["paciente_id"], fila["espera_min"], fila["categoria_triage"],
                          fila["categoria"], fila["escalado"]), ("PAC-104", 245, 4, 3, True))
        registro = motor.escalamientos["PAC-104"]
        self.assertEqual((registro["de"], registro["a"]), (4, 3))
        self.assertIn("240 min", registro["motivo"])

    def test_ca3_evento_repetido(self):
        eventos = [ev("1", "P", "llegada", "10:00"), ev("2", "P", "triage", "10:05", 3),
                   ev("3", "P", "alta", "10:06"),  # rechazado: también es idempotente
                   ev("4", "P", "inicio_atencion", "11:30", box="B1"),
                   ev("5", "P", "alta", "12:00")]
        una, dos = Motor(), Motor()
        for e in eventos:
            una.procesar(e)
            dos.procesar(e)
            self.assertEqual(dos.procesar(e)["resultado"], "duplicado")
        for e in eventos:
            dos.procesar(e)
        self.assertEqual(una.estado(), dos.estado())

    def test_ca4_alta_antes_del_triage(self):
        motor = Motor()
        motor.procesar(ev("1", "P", "llegada", "10:00"))
        r = motor.procesar(ev("2", "P", "alta", "10:05"))
        self.assertEqual(r["resultado"], "rechazado")
        self.assertEqual(motor.rechazos[0]["event_id"], "2")
        self.assertIn("fuera de orden", motor.rechazos[0]["motivo"])
        self.assertEqual(motor.pacientes["P"].estado, "esperando_triage")

    def test_ca5_dos_fallas_y_luego_funciona(self):
        for fallas in (["error", "error"], ["error_aplicado", "error_aplicado"],
                       [("ok", .3), ("ok", .3)]):  # la última: asigna, pero responde tarde
            with self.subTest(fallas=fallas):
                camas = CamasSimuladas(3, guion=[*fallas, "ok"])
                servicio = Servicio(en_espera(("P", 3, "10:00")),
                                    Conector(camas, timeout=.1, pausa=0))
                r = servicio.asignar_siguiente()
                self.assertEqual((r["resultado"], r["box"]), ("asignado", "BOX-01"))
                self.assertEqual(camas.llamadas, 3)
                self.assertEqual(camas.historial, [("P", "BOX-01")])

    def test_ca6_camas_no_responde(self):
        camas = CamasSimuladas(3, guion=[("ok", .3)] * 3)
        motor = en_espera(("P", 3, "10:00"), ("Q", 4, "10:00"))
        servicio = Servicio(motor, Conector(camas, timeout=.05, pausa=0))
        self.assertEqual(servicio.asignar_siguiente()["resultado"], PENDIENTE_BOX)
        self.assertEqual(camas.llamadas, 3)
        self.assertEqual(ids(motor.cola()), ["P", "Q"])
        self.assertEqual(motor.cola()[0]["estado"], PENDIENTE_BOX)
        self.assertEqual([a["paciente_id"] for a in motor.alertas
                          if a["tipo"] == "pendiente_de_box"], ["P"])


if __name__ == "__main__":
    unittest.main()
