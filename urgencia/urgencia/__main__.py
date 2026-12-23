"""python -m urgencia {demo,grabar,reproducir,camas,servir}"""
import argparse
import json
import threading
import traceback

from .api import crear_servidor, rutas_camas, rutas_urgencia
from .camas import CamasSimuladas, ClienteCamas, Conector
from .demo import correr_demo, grabar
from .motor import Motor, leer_eventos, leer_tiempos, reproducir
from .servicio import Servicio


def main():
    parser = argparse.ArgumentParser(prog="urgencia")
    comandos = parser.add_subparsers(dest="comando", required=True)

    comun = argparse.ArgumentParser(add_help=False)
    comun.add_argument("--tiempos", help="tiempos_objetivo.json (por defecto, los de R2)")
    comun.add_argument("--saturacion-por", choices=["vigente", "triage"], default="vigente",
                       help="qué categoría cuenta para la alerta de R7")

    r = comandos.add_parser("reproducir", parents=[comun], help="procesa un archivo de eventos")
    r.add_argument("eventos")
    r.add_argument("--hasta", help="fecha y hora límite, p. ej. 2026-12-16T12:00:00")

    c = comandos.add_parser("camas", help="levanta el sistema de camas simulado")
    c.add_argument("--puerto", type=int, default=8001)
    c.add_argument("--boxes", type=int, default=10)
    c.add_argument("--semilla", type=int)
    c.add_argument("--rapido", action="store_true", help="demoras divididas por 10")

    s = comandos.add_parser("servir", parents=[comun], help="levanta la API")
    s.add_argument("--host", default="127.0.0.1")
    s.add_argument("--puerto", type=int, default=8000)
    s.add_argument("--camas", default="http://127.0.0.1:8001")
    s.add_argument("--diario", help="archivo donde persistir el estado")
    s.add_argument("--reloj", choices=["eventos", "real"], default="eventos")
    s.add_argument("--cada", type=float, default=15, help="segundos entre mantenciones")

    d = comandos.add_parser("demo", help="panel con un día ficticio acelerado")
    d.add_argument("--host", default="127.0.0.1")
    d.add_argument("--puerto", type=int, default=8000)
    d.add_argument("--desde", default="14:20", help="hora simulada en que parte (HH:MM)")

    g = comandos.add_parser("grabar", help="exporta el panel con un día ya simulado")
    g.add_argument("carpeta")
    a = parser.parse_args()

    if a.comando == "demo":
        return correr_demo(a.host, a.puerto, a.desde)
    if a.comando == "grabar":
        return grabar(a.carpeta)

    if a.comando == "camas":
        servidor = crear_servidor(rutas_camas(CamasSimuladas(
            a.boxes, demora=(0, .6 if a.rapido else 6), semilla=a.semilla)),
                                  puerto=a.puerto)
    else:
        motor = Motor(leer_tiempos(a.tiempos) if a.tiempos else None, a.saturacion_por)
        if a.comando == "reproducir":
            reproducir(leer_eventos(a.eventos), a.hasta, motor)
            print(json.dumps({
                "ahora": motor.reloj, "cola": motor.cola(),
                "duplicados": motor.duplicados, "rechazos": motor.rechazos,
                "escalamientos": list(motor.escalamientos.values()),
                "alertas": motor.alertas}, ensure_ascii=False, indent=2, default=str))
            return
        servicio = Servicio(motor, Conector(ClienteCamas(a.camas)), a.diario,
                            a.reloj == "real")
        servidor = crear_servidor(rutas_urgencia(servicio), a.host, a.puerto)
        parar = threading.Event()

        def mantener():
            while not parar.wait(a.cada):
                try:
                    servicio.mantener()
                except Exception:
                    traceback.print_exc()

        threading.Thread(target=mantener, daemon=True).start()
    print(f"Escuchando en http://{servidor.server_address[0]}:{servidor.server_port}",
          flush=True)
    try:
        servidor.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
