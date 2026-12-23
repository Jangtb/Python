"""Une motor, conector y diario. Es seguro ante hilos concurrentes."""
import json
import os
import threading
from datetime import datetime

from .camas import CamasNoDisponible, ErrorPermanente, SinBoxes


class Servicio:
    """`reloj_real=False`: el "ahora" es el del último evento (datos históricos)."""

    def __init__(self, motor, conector, diario=None, reloj_real=False):
        self.motor, self.conector, self.reloj_real = motor, conector, reloj_real
        self.candado = threading.RLock()
        self._mantenimiento = threading.Lock()
        self._diario = self._abrir_diario(diario) if diario else None

    def _abrir_diario(self, ruta):
        archivo = open(ruta, "a+b")
        archivo.seek(0)
        fin = 0
        for linea in archivo:
            if not linea.endswith(b"\n"):
                break  # escritura cortada por una caída: nunca se confirmó
            operacion, argumentos = json.loads(linea)
            getattr(self.motor, operacion)(**argumentos)
            fin += len(linea)
        archivo.truncate(fin)
        self.motor.recuperar()
        return archivo

    def _aplicar(self, operacion, **argumentos):
        with self.candado:
            resultado = getattr(self.motor, operacion)(**argumentos)
            # Un avance de reloj sin novedades no necesita guardarse.
            if self._diario and not (operacion == "evaluar" and not resultado):
                self._diario.write(json.dumps([operacion, argumentos]).encode() + b"\n")
                self._diario.flush()
                os.fsync(self._diario.fileno())
            return resultado

    def ahora(self):
        if self.reloj_real:
            from zoneinfo import ZoneInfo
            pared = datetime.now(ZoneInfo("America/Santiago")).replace(tzinfo=None)
            return max(pared, self.motor.reloj or pared)
        return self.motor.reloj

    def procesar(self, evento):
        with self.candado:
            limite = self.ahora().isoformat() if self.reloj_real else None
            return self._aplicar("procesar", evento=evento, ahora=limite)

    def evaluar(self, ahora):
        """Avanza el reloj sin que llegue un evento."""
        return self._aplicar("evaluar", ahora=ahora.isoformat())

    def cola(self, ahora=None):
        with self.candado:
            return self.motor.cola(ahora or self.ahora())

    def resumen(self):
        with self.candado:
            return self.motor.resumen(self.ahora())

    def siguiente(self):
        with self.candado:
            return self.motor.siguiente(self.ahora())

    def asignar_siguiente(self, solo_pendientes=False):
        """Pide box para quien corresponde. No retiene el candado durante la llamada."""
        with self.candado:
            fila = self.motor.siguiente(self.ahora(), solo_pendientes)
            if fila is None:
                return None
            pedido = self._aplicar("iniciar_asignacion", paciente_id=fila["paciente_id"])
        try:
            box = self.conector.asignar(**pedido)
        except (CamasNoDisponible, SinBoxes, ErrorPermanente) as e:
            return self._fallo(pedido, str(e))
        except Exception as e:  # nunca dejar a alguien bloqueado "en curso"
            return self._fallo(pedido, f"error inesperado: {type(e).__name__}: {e}")
        with self.candado:
            return self._aplicar("confirmar_box", paciente_id=pedido["paciente_id"],
                                 clave=pedido["clave"], box=box,
                                 ahora=self.ahora().isoformat())

    def _fallo(self, pedido, motivo):
        with self.candado:
            return self._aplicar("fallar_asignacion", paciente_id=pedido["paciente_id"],
                                 motivo=motivo, ahora=self.ahora().isoformat())

    def mantener(self):
        """Tarea periódica: reloj, devolución de boxes y reintento de pendientes."""
        with self._mantenimiento:
            with self.candado:
                if self.reloj_real:
                    self.evaluar(self.ahora())
                claves = list(self.motor.liberaciones)
            for clave in claves:
                try:
                    self.conector.liberar(clave)
                except CamasNoDisponible:
                    break  # sigue anotada; se reintenta en la próxima vuelta
                except ErrorPermanente:
                    continue  # no debe frenar a las demás
                self._aplicar("confirmar_liberacion", clave=clave)
            while (r := self.asignar_siguiente(solo_pendientes=True)):
                if r["resultado"] != "asignado":
                    break
