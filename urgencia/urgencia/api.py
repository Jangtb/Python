"""API HTTP del servicio y del sistema de camas simulado (biblioteca estándar)."""
import json
import sys
import traceback
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlsplit

from .camas import ErrorCamas, ErrorPermanente, SinBoxes

PANEL = Path(__file__).with_name("panel.html")
MAXIMO_CUERPO = 5 * 1024 * 1024


class ErrorHTTP(Exception):
    def __init__(self, codigo, mensaje):
        self.codigo, self.mensaje = codigo, mensaje


class _Manejador(BaseHTTPRequestHandler):
    rutas = None  # función (metodo, ruta, consulta, cuerpo, cabeceras) -> (codigo, datos)
    timeout = 30

    def _atender(self):
        try:
            largo = int(self.headers.get("Content-Length") or 0)
            if not 0 <= largo <= MAXIMO_CUERPO:
                raise ErrorHTTP(413, "cuerpo demasiado grande")
            cuerpo = self.rfile.read(largo)
            url = urlsplit(self.path)
            consulta = {k: v[-1] for k, v in parse_qs(url.query).items()}
            codigo, datos = self.rutas(self.command, url.path, consulta, cuerpo, self.headers)
        except ErrorHTTP as e:
            codigo, datos = e.codigo, {"error": e.mensaje}
        except ValueError as e:
            codigo, datos = 400, {"error": str(e)}
        except Exception:
            traceback.print_exc(file=sys.stderr)
            codigo, datos = 500, {"error": "error interno"}
        if isinstance(datos, bytes):
            contenido, tipo = datos, "text/html"
        else:
            contenido = json.dumps(datos, ensure_ascii=False, default=str).encode()
            tipo = "application/json"
        try:
            self.send_response(codigo)
            self.send_header("Content-Type", f"{tipo}; charset=utf-8")
            self.send_header("Content-Length", str(len(contenido)))
            self.end_headers()
            self.wfile.write(contenido)
        except (BrokenPipeError, ConnectionResetError):
            pass  # el cliente dejó de esperar

    do_GET = do_POST = _atender

    def log_message(self, *_):
        pass


def crear_servidor(rutas, host="127.0.0.1", puerto=0):
    clase = type("Manejador", (_Manejador,), {"rutas": staticmethod(rutas)})
    return ThreadingHTTPServer((host, puerto), clase)


def rutas_urgencia(servicio, simulacion=None):
    motor = servicio.motor
    listas = {"/alertas": lambda: motor.alertas,
              "/escalamientos": lambda: list(motor.escalamientos.values()),
              "/rechazos": lambda: motor.rechazos,
              "/duplicados": lambda: motor.duplicados}

    def rutas(metodo, ruta, consulta, cuerpo, cabeceras):
        if metodo == "POST" and ruta == "/eventos":
            if "ndjson" in cabeceras.get("Content-Type", ""):
                datos = [json.loads(l) for l in cuerpo.splitlines() if l.strip()]
            else:
                datos = json.loads(cuerpo)
            if isinstance(datos, list):
                return 200, [servicio.procesar(e) for e in datos]
            resultado = servicio.procesar(datos)
            return (422 if resultado["resultado"] == "rechazado" else 200), resultado
        if metodo == "POST" and ruta == "/asignaciones":
            resultado = servicio.asignar_siguiente()
            if resultado is None:
                raise ErrorHTTP(404, "no hay nadie esperando box")
            return (200 if resultado["resultado"] == "asignado" else 202), resultado
        if metodo == "POST" and ruta == "/demo" and simulacion:
            return 200, simulacion.controlar(json.loads(cuerpo))
        if metodo == "GET":
            if ruta == "/":
                return 200, PANEL.read_bytes()
            if ruta == "/estado":
                return 200, {**servicio.resumen(),
                             "demo": simulacion.estado() if simulacion else None}
            if ruta == "/salud":
                return 200, {"estado": "ok"}
            if ruta == "/cola":
                return 200, servicio.cola(consulta.get("ahora"))
            if ruta == "/siguiente":
                return 200, servicio.siguiente()
            with servicio.candado:
                if ruta in listas:
                    datos = list(listas[ruta]())
                    if "tipo" in consulta:
                        datos = [d for d in datos if d.get("tipo") == consulta["tipo"]]
                    return 200, datos
                if ruta.startswith("/pacientes/"):
                    pid = unquote(ruta.removeprefix("/pacientes/"))
                    if pid in motor.pacientes:
                        return 200, {**vars(motor.pacientes[pid]),
                                     "escalamiento": motor.escalamientos.get(pid)}
        raise ErrorHTTP(404, "no encontrado")
    return rutas


def rutas_camas(camas):
    """Contrato oficial (/asignar y /estado) más /liberar, que es una extensión."""
    def rutas(metodo, ruta, consulta, cuerpo, cabeceras):
        if metodo == "GET" and ruta == "/estado":
            return 200, {"boxes": camas.boxes, "asignaciones": [
                {"paciente_id": p, "box": b} for p, b in list(camas.historial)],
                "vigentes": dict(camas.por_clave)}
        if metodo != "POST" or ruta not in ("/asignar", "/liberar"):
            raise ErrorHTTP(404, "no encontrado")
        datos = json.loads(cuerpo)
        if not isinstance(datos, dict) or not datos.get("clave"):
            raise ErrorHTTP(400, "falta clave")
        try:
            if ruta == "/liberar":
                camas.liberar(datos["clave"])
                return 200, {"liberada": True}
            pid = datos.get("paciente_id")
            if not pid:
                raise ErrorHTTP(400, "falta paciente_id")
            return 200, {"paciente_id": pid, "box": camas.asignar(
                pid, datos["clave"], datos.get("ocupados") or [])}
        except ErrorCamas as e:
            raise ErrorHTTP(503, str(e))
        except SinBoxes:
            raise ErrorHTTP(409, "sin_boxes")
        except ErrorPermanente as e:
            raise ErrorHTTP(409, str(e))
    return rutas
