"""Sistema de camas simulado, su cliente HTTP y el conector resiliente (R5)."""
import json
import random
import threading
import time
import urllib.error
import urllib.request


class ErrorCamas(Exception):
    """Falla transitoria: conviene reintentar."""


class SinBoxes(Exception):
    """Respuesta válida del sistema: no hay box libre. No se reintenta."""


class ErrorPermanente(Exception):
    """Solicitud que el sistema no aceptará aunque se repita."""


class CamasNoDisponible(Exception):
    def __init__(self, intentos):
        self.intentos = intentos
        super().__init__(f"sistema de camas sin respuesta tras {len(intentos)} intentos: "
                         + "; ".join(intentos))


class CamasSimuladas:
    """Demora 0-6 s y falla 1 de cada 5 veces.

    La mitad de las fallas ocurre *después* de asignar (respuesta perdida), que es
    el caso en que reintentar sin clave de idempotencia duplicaría el box.
    `guion` fija los primeros resultados para pruebas: "ok", "error",
    "error_aplicado" o (resultado, demora).
    """

    def __init__(self, boxes=10, demora=(0, 6), prob_falla=0.2, semilla=None, guion=()):
        self.boxes = ([f"BOX-{n}" for n in range(1, boxes + 1)]
                      if isinstance(boxes, int) else list(boxes))
        self.demora, self.prob_falla = demora, prob_falla
        self.azar = random.Random(semilla)
        self.guion = list(guion)
        self.caido = False  # True: no responde a nadie (para la demo de R6)
        self.por_clave = {}
        self.liberadas = set()
        self.historial = []  # asignaciones efectivas
        self.llamadas = 0
        self._candado = threading.Lock()

    def _resultado(self):
        self.llamadas += 1
        if self.caido:
            return "error", self.demora[1]
        if self.guion:
            paso = self.guion.pop(0)
            return paso if isinstance(paso, tuple) else (paso, 0)
        demora = self.azar.uniform(*self.demora)
        if self.azar.random() < self.prob_falla:
            return self.azar.choice(["error", "error_aplicado"]), demora
        return "ok", demora

    def _responder(self, operacion):
        with self._candado:
            resultado, demora = self._resultado()
            valor = error = None
            if resultado != "error":
                try:
                    valor = operacion()
                except (SinBoxes, ErrorPermanente) as e:
                    error = e
        time.sleep(demora)
        if resultado != "ok":
            raise ErrorCamas("503 falla simulada")
        if error:
            raise error
        return valor

    def asignar(self, paciente_id, clave, ocupados=()):
        def operacion():
            if clave in self.liberadas:
                raise ErrorPermanente("la clave ya fue liberada")
            if clave not in self.por_clave:
                usados = set(self.por_clave.values()) | set(ocupados)
                libre = next((b for b in self.boxes if b not in usados), None)
                if libre is None:
                    raise SinBoxes("no hay boxes disponibles")
                self.por_clave[clave] = libre
                self.historial.append((paciente_id, libre))
            return self.por_clave[clave]
        return self._responder(operacion)

    def liberar(self, clave):
        def operacion():
            # La marca evita que una asignación atrasada reviva la reserva.
            self.liberadas.add(clave)
            self.por_clave.pop(clave, None)
        return self._responder(operacion)


class ClienteCamas:
    """Misma interfaz que CamasSimuladas, por HTTP."""

    def __init__(self, url, timeout=3):
        self.url, self.timeout = url.rstrip("/"), timeout

    def _post(self, ruta, cuerpo):
        solicitud = urllib.request.Request(
            self.url + ruta, json.dumps(cuerpo).encode(),
            {"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(solicitud, timeout=self.timeout) as respuesta:
                return json.load(respuesta)
        except urllib.error.HTTPError as e:
            with e:
                detalle = e.read().decode(errors="replace")
            if e.code >= 500:
                raise ErrorCamas(f"HTTP {e.code}") from e
            if e.code == 409 and "sin_boxes" in detalle:
                raise SinBoxes("no hay boxes disponibles") from e
            raise ErrorPermanente(f"HTTP {e.code}: {detalle}") from e
        except (OSError, ValueError) as e:
            raise ErrorCamas(str(e)) from e

    def asignar(self, paciente_id, clave, ocupados=()):
        cuerpo = {"paciente_id": paciente_id, "clave": clave}
        if ocupados:  # extensión opcional al contrato
            cuerpo["ocupados"] = list(ocupados)
        respuesta = self._post("/asignar", cuerpo)
        return respuesta.get("box") if isinstance(respuesta, dict) else None

    def liberar(self, clave):
        self._post("/liberar", {"clave": clave})


class Conector:
    """Máximo `timeout` segundos por intento y `reintentos` tras el primero."""

    def __init__(self, sistema, timeout=3, reintentos=2, pausa=0.2):
        self.sistema, self.timeout = sistema, timeout
        self.reintentos, self.pausa = reintentos, pausa

    def asignar(self, paciente_id, clave, ocupados=()):
        box = self._con_reintentos(
            lambda: self.sistema.asignar(paciente_id, clave, ocupados))
        if not isinstance(box, str) or not box:
            raise ErrorPermanente("el sistema de camas respondió sin box")
        return box

    def liberar(self, clave):
        self._con_reintentos(lambda: self.sistema.liberar(clave))

    def _con_reintentos(self, llamada):
        fallas = []
        for intento in range(self.reintentos + 1):
            if intento:
                time.sleep(self.pausa * intento)
            try:
                return self._con_limite(llamada)
            except ErrorCamas as e:
                fallas.append(str(e))
        raise CamasNoDisponible(fallas)

    def _con_limite(self, llamada):
        # Límite sobre el total de la llamada: el timeout de un socket solo
        # limita cada lectura. Un hilo abandonado no puede cambiar nada aquí.
        salida = {}

        def correr():
            try:
                salida["valor"] = llamada()
            except Exception as e:
                salida["error"] = e

        hilo = threading.Thread(target=correr, daemon=True)
        hilo.start()
        hilo.join(self.timeout)
        if hilo.is_alive():
            raise ErrorCamas(f"sin respuesta en {self.timeout} s")
        if "error" in salida:
            raise salida["error"]
        return salida["valor"]
