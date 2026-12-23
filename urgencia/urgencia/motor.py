"""Reglas de negocio (R1-R4, R6 y R7). Sin red, sin hilos y sin reloj propio.

Todo lo que cambia el estado entra por un método público con argumentos
serializables; así el servicio puede guardar cada operación en un diario y
reconstruir el estado repitiéndolas.
"""
import json
from dataclasses import dataclass
from datetime import datetime, timedelta

ESPERANDO_TRIAGE = "esperando_triage"
EN_ESPERA = "en_espera"
PENDIENTE_BOX = "pendiente_de_box"
BOX_ASIGNADO = "box_asignado"
EN_ATENCION = "en_atencion"
ALTA = "alta"
HOSPITALIZADO = "hospitalizado"

# Estados en los que la persona sigue en la cola: el tiempo objetivo corre hasta
# el inicio de atención, así que tener box reservado no la saca de la espera.
EN_COLA = {EN_ESPERA, PENDIENTE_BOX, BOX_ASIGNADO}

# tipo de evento -> (estados desde los que es válido, estado resultante)
TRANSICIONES = {
    "llegada": ({None}, ESPERANDO_TRIAGE),
    "triage": ({ESPERANDO_TRIAGE}, EN_ESPERA),
    "inicio_atencion": (EN_COLA, EN_ATENCION),
    "alta": ({EN_ATENCION}, ALTA),
    "hospitalizacion": ({EN_ATENCION}, HOSPITALIZADO),
}

TIEMPOS_OBJETIVO = {1: 0, 2: 10, 3: 60, 4: 120, 5: 240}  # minutos (R2)
ESCALABLES = {3, 4, 5}
UMBRAL_SATURACION = 5
VENTANA_SATURACION = timedelta(hours=1)
APENAS = timedelta(microseconds=1)
TOLERANCIA_FUTURO = timedelta(minutes=5)


def leer_fecha(valor):
    """ISO 8601 -> datetime en hora local sin zona. Con zona, convierte a Chile."""
    if isinstance(valor, datetime):
        fecha = valor
    elif isinstance(valor, str):
        fecha = datetime.fromisoformat(valor.strip().replace("Z", "+00:00"))
    else:
        raise ValueError("la fecha debe ser texto ISO 8601")
    if fecha.tzinfo is not None:
        from zoneinfo import ZoneInfo
        fecha = fecha.astimezone(ZoneInfo("America/Santiago")).replace(tzinfo=None)
    return fecha


def leer_categoria(valor):
    """Acepta 3, "3" o "C3"."""
    if isinstance(valor, str):
        valor = valor.strip().upper().removeprefix("C")
        valor = int(valor) if valor in {"1", "2", "3", "4", "5"} else None
    if isinstance(valor, bool) or not isinstance(valor, int) or not 1 <= valor <= 5:
        raise ValueError("categoria debe estar entre 1 y 5")
    return valor


def _texto(valor):
    return isinstance(valor, str) and bool(valor.strip())


def _minutos(delta):
    return round(delta.total_seconds() / 60, 1)


@dataclass
class Paciente:
    id: str
    estado: str
    llegada: datetime
    ultimo_evento: datetime
    categoria: int | None = None  # la del triage; nunca se sobrescribe
    triage: datetime | None = None
    inicio: datetime | None = None
    box: str | None = None
    # Clave de idempotencia vigente ante el sistema de camas.
    clave: str | None = None
    numero_clave: int = 1
    asignacion_en_curso: bool = False


class Motor:
    def __init__(self, tiempos=None, saturacion_por="vigente"):
        if saturacion_por not in ("vigente", "triage"):
            raise ValueError("saturacion_por debe ser 'vigente' o 'triage'")
        self.tiempos = dict(tiempos or TIEMPOS_OBJETIVO)
        self.saturacion_por = saturacion_por
        self.reloj = None  # mayor instante conocido
        self.pacientes = {}
        self.vistos = {}  # event_id -> contenido canónico
        self.duplicados = []
        self.rechazos = []
        self.escalamientos = {}  # paciente_id -> registro
        self.alertas = []
        self.liberaciones = {}  # claves por liberar en el sistema de camas
        self._excedidos = set()
        self._ultima_saturacion = None

    # ---------------------------------------------------------------- eventos

    def procesar(self, evento, ahora=None):
        """Procesa un evento (R1). `ahora` solo se usa para rechazar fechas futuras."""
        if not isinstance(evento, dict):
            return self._rechazar({}, "el evento debe ser un objeto JSON")
        event_id = evento.get("event_id")
        if not _texto(event_id):
            return self._rechazar(evento, "falta event_id")

        contenido = json.dumps(evento, sort_keys=True, ensure_ascii=False)
        if event_id in self.vistos:
            distinto = self.vistos[event_id] != contenido
            self.duplicados.append({"event_id": event_id, "contenido_distinto": distinto})
            return {"resultado": "duplicado", "event_id": event_id,
                    "contenido_distinto": distinto}
        # Un id rechazado también queda usado: reenviarlo no cambia el resultado.
        self.vistos[event_id] = contenido

        tipo, pid = evento.get("tipo"), evento.get("paciente_id")
        if not _texto(pid):
            return self._rechazar(evento, "falta paciente_id")
        if not isinstance(tipo, str) or tipo not in TRANSICIONES:
            return self._rechazar(evento, f"tipo de evento desconocido: {tipo!r}")
        try:
            fecha = leer_fecha(evento.get("fecha_hora"))
        except ValueError:
            return self._rechazar(evento, "fecha_hora inválida")
        if ahora is not None and fecha > leer_fecha(ahora) + TOLERANCIA_FUTURO:
            return self._rechazar(evento, "fecha_hora en el futuro")

        paciente = self.pacientes.get(pid)
        actual = paciente.estado if paciente else None
        validos, siguiente = TRANSICIONES[tipo]
        if actual not in validos:
            return self._rechazar(
                evento, f"fuera de orden: {tipo} no es válido con la persona "
                        f"en estado {actual or 'sin llegada registrada'}")
        if paciente and fecha < paciente.ultimo_evento:
            return self._rechazar(
                evento, "fuera de orden: fecha_hora anterior al último evento "
                        f"aceptado de la persona ({paciente.ultimo_evento.isoformat()})")

        categoria = None
        if tipo == "triage":
            try:
                categoria = leer_categoria(evento.get("categoria"))
            except ValueError as error:
                return self._rechazar(evento, str(error))
        if tipo == "inicio_atencion" and not _texto(evento.get("box")):
            return self._rechazar(evento, "inicio_atencion requiere box")

        # Antes de aplicar: quien se atiende ahora pudo haberse excedido.
        self._avanzar(fecha)
        if tipo == "llegada":
            paciente = self.pacientes[pid] = Paciente(pid, siguiente, fecha, fecha)
        elif tipo == "triage":
            paciente.categoria, paciente.triage = categoria, fecha
        elif tipo == "inicio_atencion":
            self._iniciar_atencion(paciente, evento["box"].strip(), fecha)
        else:
            self._soltar_clave(paciente)
        paciente.estado = siguiente
        paciente.ultimo_evento = fecha
        self._avanzar(fecha)
        self._revisar_saturacion()
        return {"resultado": "aceptado", "event_id": event_id,
                "paciente_id": pid, "estado": siguiente}

    def _rechazar(self, evento, motivo):
        registro = {"event_id": evento.get("event_id"),
                    "paciente_id": evento.get("paciente_id"),
                    "tipo": evento.get("tipo"),
                    "fecha_hora": evento.get("fecha_hora"), "motivo": motivo}
        self.rechazos.append(registro)
        return {"resultado": "rechazado", **registro}

    def _iniciar_atencion(self, paciente, box, fecha):
        # El evento relata algo que ya pasó: se acepta aunque choque, y se avisa.
        ocupante = self._ocupante(box, excepto=paciente.id)
        if ocupante:
            self._alertar("conflicto_box", fecha, paciente.id,
                          f"{box} ya figura en uso por {ocupante}")
        if paciente.clave and paciente.box != box:
            self._soltar_clave(paciente)
        paciente.box, paciente.inicio = box, fecha

    # ----------------------------------------------------------------- tiempo

    def evaluar(self, ahora):
        """Avance del reloj sin evento. Devuelve True si registró algo nuevo."""
        antes = len(self.alertas), len(self.escalamientos)
        self._avanzar(leer_fecha(ahora))
        self._revisar_saturacion()
        return antes != (len(self.alertas), len(self.escalamientos))

    def _avanzar(self, instante):
        """Recorre en orden cada vencimiento intermedio, para que atrasos y
        escalamientos no dependan de cada cuánto llegan eventos o se evalúa.

        La saturación, en cambio, se revisa solo al procesar un evento o evaluar:
        así lo hacen los resultados oficiales del desafío."""
        while (vencimiento := self._proximo_vencimiento(instante)):
            self.reloj = vencimiento
            self._registrar_esperas()
        self.reloj = max(self.reloj or instante, instante)
        self._registrar_esperas()

    def _proximo_vencimiento(self, instante):
        if self.reloj is None:
            return None
        candidatos = []
        for p in self._esperando():
            objetivo = timedelta(minutes=self.tiempos[p.categoria])
            # R4 dice "más de": rige apenas después del límite.
            candidatos.append(p.triage + objetivo + APENAS)
            if p.categoria in ESCALABLES:
                candidatos.append(p.triage + 2 * objetivo + APENAS)
        return min((c for c in candidatos if self.reloj < c < instante), default=None)

    def _registrar_esperas(self):
        for p in self._esperando():
            limite = p.triage + timedelta(minutes=self.tiempos[p.categoria])
            if self.reloj > limite and p.id not in self._excedidos:
                self._excedidos.add(p.id)
                self._alertar("tiempo_excedido", limite, p.id,
                              f"C{p.categoria}: superó su objetivo de "
                              f"{self.tiempos[p.categoria]} min")
            vigente = self._vigente(p, self.reloj)
            if vigente != p.categoria and p.id not in self.escalamientos:
                doble = 2 * self.tiempos[p.categoria]
                self.escalamientos[p.id] = {
                    "paciente_id": p.id, "de": p.categoria, "a": vigente,
                    "momento": (p.triage + timedelta(minutes=doble)).isoformat(),
                    "motivo": f"Espera en C{p.categoria} mayor a {doble} min, el doble "
                              f"de su objetivo de {self.tiempos[p.categoria]} min "
                              f"(triage {p.triage.isoformat()})"}

    def _vigente(self, p, ahora):
        """Categoría tras R4. Se deriva siempre de la del triage, por lo que
        nadie puede subir más de una vez."""
        doble = timedelta(minutes=2 * self.tiempos[p.categoria])
        sube = p.categoria in ESCALABLES and ahora - p.triage > doble
        return p.categoria - 1 if sube else p.categoria

    def _revisar_saturacion(self):
        if self.reloj is None:
            return
        en_c3 = [p.id for p in self._esperando() if 3 == (
            p.categoria if self.saturacion_por == "triage"
            else self._vigente(p, self.reloj))]
        ultima = self._ultima_saturacion
        if len(en_c3) >= UMBRAL_SATURACION and (
                ultima is None or self.reloj - ultima >= VENTANA_SATURACION):
            self._ultima_saturacion = self.reloj
            self._alertar("saturacion", self.reloj, None,
                          f"{len(en_c3)} personas en C3 esperando")

    def _alertar(self, tipo, momento, paciente_id, detalle):
        self.alertas.append({"id": len(self.alertas) + 1, "tipo": tipo,
                             "momento": momento.isoformat(timespec="seconds"),
                             "paciente_id": paciente_id, "detalle": detalle})

    # -------------------------------------------------------------- consultas

    def _esperando(self):
        return [p for p in self.pacientes.values() if p.estado in EN_COLA]

    def cola(self, ahora=None):
        """Cola ordenada (R3) en `ahora`. Solo lectura: no registra nada."""
        ahora = leer_fecha(ahora) if ahora is not None else self.reloj
        if ahora is None:
            return []
        if self.reloj and ahora < self.reloj:
            raise ValueError("no se puede consultar un instante anterior al último "
                             f"procesado ({self.reloj.isoformat()})")
        orden = sorted(self._esperando(), key=lambda p: (
            self._vigente(p, ahora), p.triage, p.llegada, p.id))
        filas = []
        for posicion, p in enumerate(orden, 1):
            vigente, espera = self._vigente(p, ahora), ahora - p.triage
            objetivo = timedelta(minutes=self.tiempos[p.categoria])
            filas.append({
                "posicion": posicion, "paciente_id": p.id,
                "categoria": vigente, "categoria_triage": p.categoria,
                "escalado": vigente != p.categoria,
                "motivo": (f"escalada de C{p.categoria} a C{vigente}: espera "
                           f"{int(espera.total_seconds() // 60)} min > 2 x "
                           f"{self.tiempos[p.categoria]} min"
                           if vigente != p.categoria else None),
                "triage": p.triage.isoformat(),
                "espera_min": _minutos(espera),
                "objetivo_min": self.tiempos[p.categoria],
                "excedido": espera > objetivo,
                "exceso_min": max(0, _minutos(espera - objetivo)),
                "estado": p.estado, "box": p.box})
        return filas

    def siguiente(self, ahora=None, solo_pendientes=False):
        """Primera persona de la cola que aún necesita box."""
        for fila in self.cola(ahora):
            if (fila["estado"] == BOX_ASIGNADO
                    or self.pacientes[fila["paciente_id"]].asignacion_en_curso
                    or solo_pendientes and fila["estado"] != PENDIENTE_BOX):
                continue
            return fila
        return None

    def resumen(self, ahora=None):
        """Todo lo que muestra el panel, en una sola lectura coherente."""
        ahora = leer_fecha(ahora) if ahora is not None else self.reloj
        estados = [p.estado for p in self.pacientes.values()]
        return {
            "ahora": ahora and ahora.isoformat(timespec="seconds"),
            "cola": self.cola(ahora), "siguiente": self.siguiente(ahora),
            "boxes": [{"box": p.box, "paciente_id": p.id, "categoria": p.categoria,
                       "estado": p.estado}
                      for p in sorted((p for p in self.pacientes.values()
                                       if p.estado in (BOX_ASIGNADO, EN_ATENCION)),
                                      key=lambda p: p.box)],
            "por_estado": {e: estados.count(e) for e in set(estados)},
            "alertas": list(self.alertas), "rechazos": list(self.rechazos),
            "duplicados": list(self.duplicados),
            "escalamientos": list(self.escalamientos.values())}

    def estado(self):
        """Estado de negocio completo y comparable (excluye el conteo de duplicados)."""
        return json.loads(json.dumps({
            "reloj": self.reloj, "pacientes": {k: vars(p) for k, p in self.pacientes.items()},
            "rechazos": self.rechazos, "escalamientos": self.escalamientos,
            "alertas": self.alertas, "liberaciones": list(self.liberaciones)},
            default=str))

    # -------------------------------------------------------------------- box

    def _ocupante(self, box, excepto=None):
        return next((p.id for p in self.pacientes.values()
                     if p.box == box and p.id != excepto
                     and p.estado in (BOX_ASIGNADO, EN_ATENCION)), None)

    def _soltar_clave(self, paciente):
        if paciente.clave:
            self.liberaciones[paciente.clave] = True
            paciente.clave = None

    def iniciar_asignacion(self, paciente_id):
        """Reserva el turno de la persona y entrega qué pedir al sistema de camas.

        Mientras no se resuelva, la clave es la misma en todos los intentos."""
        p = self.pacientes[paciente_id]
        if p.estado not in (EN_ESPERA, PENDIENTE_BOX) or p.asignacion_en_curso:
            raise ValueError(f"{paciente_id} no está disponible para asignar box")
        p.asignacion_en_curso = True
        p.clave = p.clave or f"{p.id}:box:{p.numero_clave}"
        ocupados = sorted({o.box for o in self.pacientes.values()
                           if o.box and o.estado in (BOX_ASIGNADO, EN_ATENCION)})
        return {"paciente_id": p.id, "clave": p.clave, "ocupados": ocupados}

    def confirmar_box(self, paciente_id, clave, box, ahora):
        p = self.pacientes[paciente_id]
        p.asignacion_en_curso = False
        if p.estado not in (EN_ESPERA, PENDIENTE_BOX):
            # La atendieron por otra vía mientras esperábamos: devolver el box.
            self.liberaciones[clave] = True
            return {"resultado": "descartado", "paciente_id": p.id, "estado": p.estado}
        ocupante = self._ocupante(box, excepto=p.id)
        if ocupante:
            self._alertar("conflicto_box", leer_fecha(ahora), p.id,
                          f"el sistema de camas ofreció {box}, en uso por {ocupante}")
            self._soltar_clave(p)
            p.numero_clave += 1
            return self.fallar_asignacion(p.id, f"{box} está en uso", ahora)
        p.estado, p.box = BOX_ASIGNADO, box
        return {"resultado": "asignado", "paciente_id": p.id, "box": box}

    def fallar_asignacion(self, paciente_id, motivo, ahora):
        """R6: queda pendiente, en su mismo lugar de la cola, con una sola alerta."""
        p = self.pacientes[paciente_id]
        p.asignacion_en_curso = False
        if p.estado == EN_ESPERA:
            p.estado = PENDIENTE_BOX
            self._alertar("pendiente_de_box", leer_fecha(ahora), p.id, motivo)
        return {"resultado": p.estado, "paciente_id": p.id, "motivo": motivo}

    def confirmar_liberacion(self, clave):
        self.liberaciones.pop(clave, None)

    def recuperar(self):
        """Tras un reinicio: lo que estaba en curso se vuelve a pedir con la misma clave."""
        for p in self.pacientes.values():
            p.asignacion_en_curso = False


def leer_tiempos(ruta):
    """Acepta {"C1": 0, ...} o {"1": 0, ...}, directo o dentro de una clave."""
    with open(ruta, encoding="utf-8") as archivo:
        datos = json.load(archivo)
    for candidato in [datos, *(datos.values() if isinstance(datos, dict) else [])]:
        if not isinstance(candidato, dict):
            continue
        claves = {str(k).upper().removeprefix("C"): v for k, v in candidato.items()}
        tiempos = {n: claves.get(str(n)) for n in range(1, 6)}
        if all(isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0
               for v in tiempos.values()):
            return tiempos
    raise ValueError(f"{ruta}: no encuentro los minutos de las categorías 1 a 5")


def leer_eventos(ruta):
    """Una línea ilegible se entrega como None para que quede como rechazo."""
    with open(ruta, encoding="utf-8-sig") as archivo:
        for linea in archivo:
            if linea.strip():
                try:
                    yield json.loads(linea)
                except json.JSONDecodeError:
                    yield None


def reproducir(eventos, hasta=None, motor=None):
    """Procesa en orden de recepción los eventos con fecha_hora <= hasta."""
    motor = motor or Motor()
    hasta = leer_fecha(hasta) if hasta else None
    for evento in eventos:
        if hasta and isinstance(evento, dict):
            try:
                if leer_fecha(evento.get("fecha_hora")) > hasta:
                    continue
            except ValueError:
                pass  # el motor lo rechaza e informa
        motor.procesar(evento)
    if hasta:
        motor.evaluar(hasta)
    return motor
