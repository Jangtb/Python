"""Demo: un día ficticio acelerado sobre el servicio real.

Las llegadas y triages salen de datos/oficial/eventos.jsonl (con sus repetidos y
fuera de orden). El inicio de atención y el alta los genera la simulación a partir
del box que el servicio realmente asignó, para que la historia sea coherente.
"""
import heapq
import json
import random
import threading
import time
import traceback
from datetime import datetime, timedelta
from pathlib import Path

from .api import PANEL, crear_servidor, rutas_urgencia
from .camas import CamasSimuladas, Conector
from .motor import BOX_ASIGNADO, Motor, leer_eventos, leer_fecha
from .servicio import Servicio

EVENTOS = Path(__file__).parent.parent / "datos" / "oficial" / "eventos.jsonl"
MINUTO = timedelta(minutes=1)
ATENCION = (40, 110)  # minutos que dura una atención


class Simulacion:
    def __init__(self, servicio, camas, eventos, semilla=5):
        self.servicio, self.camas = servicio, camas
        self.eventos = self._solo_ingresos(eventos)
        self.inicio = leer_fecha(self.eventos[0]["fecha_hora"]) - MINUTO
        self.fin = leer_fecha(self.eventos[-1]["fecha_hora"]).replace(hour=18, minute=0)
        self.ahora = self.inicio
        self.azar = random.Random(semilla)
        self.agenda, self.programados, self.numero = [], set(), 0
        self.ultimo = None
        self.pausa, self.automatico, self.velocidad = False, True, 1  # min por segundo

    @staticmethod
    def _solo_ingresos(eventos):
        """Quita lo que ocurre tras el triage, pero deja las altas fuera de orden."""
        con_triage, salida = set(), []
        for e in eventos:
            if e["tipo"] == "triage":
                con_triage.add(e["paciente_id"])
            elif e["tipo"] != "llegada" and e["paciente_id"] in con_triage:
                continue
            salida.append(e)
        return salida

    def paso(self):
        """Avanza un minuto simulado."""
        with self.servicio.candado:
            self.ahora += MINUTO
            while self.eventos and leer_fecha(self.eventos[0]["fecha_hora"]) <= self.ahora:
                self._enviar(self.eventos.pop(0))
            while self.agenda and self.agenda[0][0] <= self.ahora:
                self._enviar(heapq.heappop(self.agenda)[2])
            self.servicio.evaluar(self.ahora)
            for p in self.servicio.motor.pacientes.values():
                if p.estado == BOX_ASIGNADO and p.id not in self.programados:
                    self.programados.add(p.id)
                    inicio = self.ahora + self.azar.randint(1, 4) * MINUTO
                    termino = inicio + self.azar.randint(*ATENCION) * MINUTO
                    self._agendar(inicio, p.id, "inicio_atencion", p.box)
                    self._agendar(termino, p.id,
                                  "hospitalizacion" if self.azar.random() < .15 else "alta")

    def _evento(self, fecha, pid, tipo, box=None):
        self.numero += 1
        return {"event_id": f"SIM-{self.numero:04d}", "paciente_id": pid, "tipo": tipo,
                "fecha_hora": fecha.isoformat(), "categoria": None, "box": box}

    def _agendar(self, fecha, *datos):
        evento = self._evento(fecha, *datos)
        heapq.heappush(self.agenda, (fecha, self.numero, evento))

    def _enviar(self, evento):
        self.ultimo = evento
        return self.servicio.procesar(evento)

    def asignar(self):
        """Pide box para el siguiente solo si, por lo que se sabe, queda alguno libre."""
        total = len(self.camas.boxes)
        hay_libre = len(self.servicio.resumen()["boxes"]) < total
        if hay_libre and (self.camas.caido or len(self.camas.por_clave) < total):
            return self.servicio.asignar_siguiente()

    def estado(self):
        return {"pausa": self.pausa, "automatico": self.automatico,
                "velocidad": self.velocidad, "caido": self.camas.caido,
                "boxes": self.camas.boxes, "terminado": self.ahora >= self.fin}

    def controlar(self, orden):
        if not isinstance(orden, dict):
            raise ValueError("se espera un objeto JSON")
        for campo in ("pausa", "automatico"):
            if campo in orden:
                setattr(self, campo, bool(orden[campo]))
        if "caido" in orden:
            self.camas.caido = bool(orden["caido"])
        if "velocidad" in orden:
            if orden["velocidad"] not in (.5, 1, 2, 4):
                raise ValueError("velocidad debe ser 0.5, 1, 2 o 4")
            self.velocidad = orden["velocidad"]
        resultado = None
        with self.servicio.candado:
            if orden.get("accion") == "repetir_evento" and self.ultimo:
                resultado = self.servicio.procesar(self.ultimo)
            elif orden.get("accion") == "alta_sin_triage":
                resultado = self.servicio.procesar(
                    self._evento(self.ahora, "PAC-900", "alta"))
        return {**self.estado(), "resultado": resultado}


def preparar(boxes=8, escala=1):
    """`escala` acorta por igual demoras y esperas del conector."""
    camas = CamasSimuladas(boxes, demora=(0, 6 * escala), semilla=5)
    conector = Conector(camas, timeout=3 * escala, pausa=.2 * escala)
    return Simulacion(Servicio(Motor(), conector), camas, leer_eventos(EVENTOS))


def correr_demo(host, puerto, desde):
    sim = preparar()
    try:
        hora = datetime.strptime(desde, "%H:%M")
    except ValueError:
        raise SystemExit("--desde debe tener el formato HH:MM") from None
    partida = min(sim.inicio.replace(hour=hora.hour, minute=hora.minute), sim.fin)
    # Lo anterior a la partida se simula al instante, sin las demoras de camas.
    normal = sim.camas.demora, sim.servicio.conector.pausa
    sim.camas.demora, sim.servicio.conector.pausa = (0, 0), 0
    while sim.ahora < partida:
        sim.paso()
        sim.servicio.mantener()
        sim.asignar()
    sim.camas.demora, sim.servicio.conector.pausa = normal

    def repetir(tarea, cada):
        def ciclo():
            while True:
                time.sleep(cada() if callable(cada) else cada)
                try:
                    tarea()
                except Exception:
                    traceback.print_exc()
        threading.Thread(target=ciclo, daemon=True).start()

    def activa():
        return not sim.pausa and sim.ahora < sim.fin

    repetir(lambda: activa() and sim.paso(), lambda: 1 / sim.velocidad)
    repetir(lambda: activa() and sim.servicio.mantener(), 1)
    for _ in range(2):
        repetir(lambda: activa() and sim.automatico and sim.asignar(), .5)
    servidor = crear_servidor(rutas_urgencia(sim.servicio, sim), host, puerto)
    print(f"Panel de la demo en http://{host}:{servidor.server_port}  (Ctrl+C para salir)",
          flush=True)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass


LISTAS = ("alertas", "rechazos", "duplicados", "escalamientos")
CAIDA = ("14:30", "15:10")


def grabar(carpeta):
    """Simula el día completo (demoras 100 veces más cortas) y exporta el panel."""
    sim, cuadros = preparar(escala=1 / 100), []
    while sim.ahora < sim.fin:
        sim.paso()
        sim.camas.caido = CAIDA[0] <= sim.ahora.strftime("%H:%M") < CAIDA[1]
        sim.servicio.mantener()
        sim.asignar()
        cuadro = sim.servicio.resumen()
        completas = {lista: cuadro[lista] for lista in LISTAS}
        # Las listas solo crecen: basta guardar cuántas filas había en cada cuadro.
        cuadros.append({**cuadro, **{k: len(v) for k, v in completas.items()},
                        "siguiente": (cuadro["siguiente"] or {}).get("paciente_id"),
                        "caido": sim.camas.caido})
    carpeta = Path(carpeta)
    carpeta.mkdir(parents=True, exist_ok=True)
    (carpeta / "index.html").write_text(
        PANEL.read_text("utf-8").replace('data-modo="vivo"', 'data-modo="grabacion"'), "utf-8")
    for alerta in completas["alertas"]:  # los tiempos que se muestran son los reales
        alerta["detalle"] = alerta["detalle"].replace("en 0.03 s", "en 3 s")
    (carpeta / "grabacion.json").write_text(
        json.dumps({"boxes": sim.camas.boxes, "caida": CAIDA, **completas, "cuadros": cuadros},
                   ensure_ascii=False, separators=(",", ":")), "utf-8")
    print(f"{len(cuadros)} cuadros en {carpeta}")
