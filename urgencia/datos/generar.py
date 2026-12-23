"""Genera datos SINTÉTICOS propios con el formato del enunciado.

No son los archivos oficiales del desafío. Uso: python datos/generar.py
"""
import json
import random
from datetime import datetime, timedelta
from pathlib import Path


def generar(semilla=5, pacientes=72):
    """Devuelve (eventos, ids repetidos, ids fuera de orden)."""
    azar = random.Random(semilla)
    inicio = datetime(2026, 12, 16, 7, 0)
    base = []
    for n in range(1, pacientes + 1):
        pid = f"PAC-{n:03d}"
        t = inicio + timedelta(minutes=azar.randint(0, 690))
        categoria = azar.choices([1, 2, 3, 4, 5], [3, 12, 40, 30, 15])[0]
        media = {1: 1, 2: 9, 3: 80, 4: 150, 5: 250}[categoria]
        base.append((t, pid, "llegada", None, None))
        t += timedelta(minutes=azar.randint(2, 12))
        base.append((t, pid, "triage", categoria, None))
        t += timedelta(minutes=round(azar.uniform(0.4, 1.8) * media))
        base.append((t, pid, "inicio_atencion", None, f"BOX-{azar.randint(1, 30):02d}"))
        t += timedelta(minutes=azar.randint(15, 90))
        base.append((t, pid, "hospitalizacion" if azar.random() < .15 else "alta", None, None))
    fin = inicio + timedelta(hours=12)
    base = sorted((b for b in base if b[0] <= fin), key=lambda b: b[0])
    eventos = [dict(paciente_id=p, tipo=tipo, fecha_hora=t.isoformat(), categoria=c, box=b)
               for t, p, tipo, c, b in base]
    # Fuera de orden: un alta para alguien que llegó y aún no tiene triage.
    fuera = []
    llegadas = [e for e in eventos if e["tipo"] == "llegada"]
    for llegada in azar.sample(llegadas, 6):
        malo = {**llegada, "tipo": "alta"}
        eventos.insert(eventos.index(llegada) + 1, malo)
        fuera.append(malo)
    for n, e in enumerate(eventos, 1):
        e["event_id"] = f"EV-{n:04d}"
    repetidos = azar.sample([e for e in eventos if e not in fuera], 12)
    for e in repetidos:
        eventos.insert(min(eventos.index(e) + azar.randint(1, 8), len(eventos)), dict(e))
    return eventos, [e["event_id"] for e in repetidos], [e["event_id"] for e in fuera]


def referencia(eventos, hasta=None):
    """Cola y alertas de saturación por fuerza bruta, sin usar el motor.

    Recorre el día cada medio minuto. Recibe eventos sin repetidos ni fuera de
    orden; así los valores esperados de las pruebas no salen del código probado.
    """
    objetivo = {1: 0, 2: 10, 3: 60, 4: 120, 5: 240}
    cero = datetime.fromisoformat(eventos[0]["fecha_hora"])

    def minuto(fecha):
        return (datetime.fromisoformat(fecha) - cero).total_seconds() / 60

    fin = minuto(hasta or eventos[-1]["fecha_hora"])
    en_espera, saturaciones, pendientes = {}, [], list(eventos)
    llegadas = {e["paciente_id"]: e["fecha_hora"] for e in eventos if e["tipo"] == "llegada"}

    def vigente(categoria, triage, t):
        return categoria - (categoria >= 3 and t - triage > 2 * objetivo[categoria])

    def revisar(t):
        en_c3 = sum(vigente(c, tr, t) == 3 for c, tr in en_espera.values())
        if en_c3 >= 5 and (not saturaciones or t - saturaciones[-1] >= 60):
            saturaciones.append(t)

    t = 0
    while t <= fin:
        while pendientes and minuto(pendientes[0]["fecha_hora"]) <= t:
            e = pendientes.pop(0)
            if e["tipo"] == "triage":
                en_espera[e["paciente_id"]] = (e["categoria"], minuto(e["fecha_hora"]))
            elif e["tipo"] == "inicio_atencion":
                del en_espera[e["paciente_id"]]
            revisar(t)
        revisar(t)
        t += .5
    cola = sorted((vigente(c, tr, fin), tr, llegadas[pid], pid) for pid, (c, tr) in en_espera.items())
    return ([{"paciente_id": pid, "categoria": c, "escalado": c != en_espera[pid][0]}
             for c, _, _, pid in cola],
            [(cero + timedelta(minutes=int(t))).isoformat() for t in saturaciones])


def ejemplos(eventos, repetidos, fuera, hasta="2026-12-16T12:00:00"):
    vistos, validos = set(fuera), []
    for e in eventos:
        if e["event_id"] not in vistos:
            validos.append(e)
            vistos.add(e["event_id"])
    fechas = {e["event_id"]: e["fecha_hora"] for e in eventos}
    return {
        "aviso": "Datos 100 % ficticios.",
        "criterios_1_y_2": {
            "ahora": "2026-12-16T11:05:00",
            # Transcrito a mano del enunciado.
            "personas": [
                {"paciente_id": "PAC-101", "categoria": 3, "triage": "2026-12-16T10:00:00"},
                {"paciente_id": "PAC-102", "categoria": 4, "triage": "2026-12-16T10:05:00"},
                {"paciente_id": "PAC-103", "categoria": 2, "triage": "2026-12-16T10:20:00"},
                {"paciente_id": "PAC-104", "categoria": 4, "triage": "2026-12-16T07:00:00"}],
            "cola": [
                {"paciente_id": "PAC-103", "categoria": 2, "escalado": False},
                {"paciente_id": "PAC-104", "categoria": 3, "escalado": True},
                {"paciente_id": "PAC-101", "categoria": 3, "escalado": False},
                {"paciente_id": "PAC-102", "categoria": 4, "escalado": False}]},
        "dia_completo": {
            "hasta": hasta,
            "cola": referencia(validos, hasta)[0],
            "duplicados": sorted(i for i in repetidos if fechas[i] <= hasta),
            "rechazos": sorted(i for i in fuera if fechas[i] <= hasta),
            "alertas_saturacion": referencia(validos)[1]}}


if __name__ == "__main__":
    destino = Path(__file__).parent / "ejemplo" / "eventos.jsonl"
    eventos, repetidos, fuera = generar()
    destino.with_name("ejemplos_aceptacion.json").write_text(
        json.dumps(ejemplos(eventos, repetidos, fuera), ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8")
    destino.write_text("".join(json.dumps(e, ensure_ascii=False) + "\n" for e in eventos),
                       encoding="utf-8")
    print(f"{len(eventos)} eventos, {len(repetidos)} repetidos, {len(fuera)} fuera de orden")
