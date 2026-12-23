from urgencia.motor import Motor

DIA = "2026-12-16T"


def ev(event_id, pid, tipo, hora, categoria=None, box=None):
    return {"event_id": event_id, "paciente_id": pid, "tipo": tipo,
            "fecha_hora": f"{DIA}{hora}:00", "categoria": categoria, "box": box}


def en_espera(*personas, motor=None):
    """personas: (paciente_id, categoria, hora de triage)."""
    motor = motor or Motor()
    for pid, categoria, hora in sorted(personas, key=lambda p: p[2]):
        for tipo in ("llegada", "triage"):
            r = motor.procesar(ev(f"{pid}-{tipo}", pid, tipo, hora,
                                  categoria if tipo == "triage" else None))
            assert r["resultado"] == "aceptado", r
    return motor


def ids(cola):
    return [f["paciente_id"] for f in cola]


CASO_11_05 = [("PAC-101", 3, "10:00"), ("PAC-102", 4, "10:05"),
              ("PAC-103", 2, "10:20"), ("PAC-104", 4, "07:00")]
