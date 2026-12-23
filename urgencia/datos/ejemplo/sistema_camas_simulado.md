# Contrato del sistema de camas simulado

Versión propia, escrita a partir del enunciado. Implementación: `urgencia/camas.py`.

| Operación | Cabecera obligatoria | Cuerpo | Respuesta correcta |
|---|---|---|---|
| `POST /asignaciones` | `Idempotency-Key` | `{"paciente_id": "PAC-101", "ocupados": ["BOX-02"]}` | `200 {"box": "BOX-01"}` |
| `POST /liberaciones` | `Idempotency-Key` | `{}` | `200 {"liberada": true}` |
| `GET /boxes` | | | `200 {"boxes": [...], "asignados": {clave: box}}` |

- **Demora:** entre 0 y 6 segundos, uniforme, en cada `POST`.
- **Fallas:** 1 de cada 5 `POST` responde `503`. En la mitad de ellas la operación **sí se aplicó** y
  solo se perdió la respuesta.
- **Idempotencia:** repetir una clave devuelve el mismo box y no asigna otro.
- **Clave liberada:** no se puede reutilizar (`409`). Así, una asignación atrasada no revive la reserva.
- **Sin boxes libres:** `409 {"error": "sin_boxes"}`. Es una respuesta válida: no se reintenta de inmediato.
- `ocupados` informa boxes en uso que este sistema podría no conocer.
