# Urgencia: quién sigue y a quién se le pasó el tiempo

Servicio que recibe los eventos de una urgencia, ordena la cola, avisa cuando alguien supera su
tiempo objetivo y asigna box a través de un sistema de camas que falla a veces. Incluye un panel web
para el jefe de turno. **Todos los datos son ficticios.**

Solo necesita Python 3.10 o superior, sin instalar nada (en Windows, además, `pip install tzdata`).

![Panel con quien sigue, la cola, las alertas y los boxes](docs/panel.png)

## Entregables

| Se pide | Dónde está |
|---|---|
| API, librería o servicio | `urgencia/` ([cómo usarlo](#usarlo-como-servicio)) |
| Sistema de camas simulado según el contrato | `urgencia/camas.py`, según `datos/oficial/sistema_camas_simulado.md` |
| Pruebas de los criterios de aceptación | `tests/test_aceptacion.py` ([cómo correrlas](#pruebas)) |
| Modelo de estados, decisiones y uso de IA | [Estados](#modelo-de-estados), [decisiones](#decisiones), [uso de IA](#uso-de-ia) |
| Adicional: demo con alertas | [Ver la demo](#ver-la-demo) |

## Ver la demo

```bash
cd urgencia
python -m urgencia demo
```

Abre http://127.0.0.1:8000. Parte a las 14:20 de un día simulado que avanza un minuto por segundo.

- **Activar avisos:** sonido y notificaciones del navegador con cada alerta nueva.
- **Cortar sistema de camas:** la siguiente persona pasa a «pendiente de box», se alerta y sigue en la
  cola. Al restablecerlo recibe box sola.
- **Repetir último evento** y **Enviar alta sin triage:** muestran que lo repetido no tiene efecto y lo
  fuera de orden se rechaza con su motivo.
- Con **Asignación automática** apagada, el botón **Asignar box** deja la decisión al jefe de turno.

`python -m urgencia grabar carpeta` exporta el mismo panel con el día ya simulado, para publicarlo
como sitio estático (`index.html` y `grabacion.json`).

## Pruebas

```bash
python -m unittest discover -s tests -t .
```

| Criterio | Prueba en `tests/test_aceptacion.py` |
|---|---|
| CA1 orden de la cola | `test_ca1_orden_de_la_cola` |
| CA2 escalamiento con motivo | `test_ca2_escalamiento_con_motivo` |
| CA3 evento repetido | `test_ca3_evento_repetido` |
| CA4 alta antes del triage | `test_ca4_alta_antes_del_triage` |
| CA5 falla dos veces y luego funciona | `test_ca5_dos_fallas_y_luego_funciona` |
| CA6 camas no responde | `test_ca6_camas_no_responde` |

Además de los criterios, cada regla tiene pruebas de sus casos límite:

| Regla | Clases en `tests/` |
|---|---|
| R1 eventos válidos, repetidos y fuera de orden | `test_motor.py`: `Eventos`, `Archivo` |
| R2 tiempos objetivo y R4 escalamiento único | `test_motor.py`: `Tiempos` |
| R3 orden de la cola | CA1 y `test_motor.py`: `Archivo` |
| R5 box, reintentos e idempotencia, y R6 pendiente de box | `test_servicio.py`: `Asignacion`, `Diario`, `HTTP`, `Simulador` |
| R7 saturación, una por hora | `test_motor.py`: `Saturacion` |

El resultado se compara además con los archivos oficiales del desafío (`datos/oficial/`, sin modificar).
Coincide todo: la cola de las 11:05 con sus motivos, la cola de las 12:00 (25 personas), los 5
duplicados, los 4 rechazos y las 11 alertas de saturación del día. También se prueban concurrencia,
reinicios, límites exactos y la API HTTP.

## Usarlo como servicio

En dos terminales:

```bash
python -m urgencia camas --semilla 1
```

```bash
python -m urgencia servir --reloj real --diario estado.jsonl
```

Con `--rapido`, el sistema de camas divide sus demoras por 10.

| Ruta | Uso |
|---|---|
| `POST /eventos` | Un evento, una lista JSON o NDJSON. Un evento rechazado responde `422` |
| `GET /cola?ahora=2026-12-16T11:05:00` | Cola ordenada; `ahora` es opcional |
| `GET /siguiente` | A quién llamar |
| `POST /asignaciones` | Pide box para quien sigue. `202` si quedó pendiente |
| `GET /alertas?tipo=saturacion` | `tiempo_excedido`, `pendiente_de_box`, `saturacion`, `conflicto_box` |
| `GET /escalamientos`, `/rechazos`, `/duplicados` | Registros |
| `GET /pacientes/PAC-101`, `/estado`, `/` | Una persona, todo junto, y el panel |

Para procesar un archivo sin levantar nada:

```bash
python -m urgencia reproducir datos/oficial/eventos.jsonl --hasta 2026-12-16T12:00:00
```

## Modelo de estados

```mermaid
stateDiagram-v2
    [*] --> esperando_triage: llegada
    esperando_triage --> en_espera: triage
    en_espera --> box_asignado: camas entrega box
    en_espera --> pendiente_de_box: camas no responde
    pendiente_de_box --> box_asignado: reintento periódico
    en_espera --> en_atencion: inicio_atencion
    pendiente_de_box --> en_atencion: inicio_atencion
    box_asignado --> en_atencion: inicio_atencion
    en_atencion --> alta: alta
    en_atencion --> hospitalizado: hospitalizacion
```

`en_espera`, `pendiente_de_box` y `box_asignado` están **en la cola**: el tiempo objetivo corre hasta
el inicio de atención. Cualquier otra transición se rechaza y se informa.

## Arquitectura

| Archivo | Responsabilidad |
|---|---|
| `urgencia/motor.py` | Reglas R1 a R4, R6 y R7. Sin red, hilos ni reloj propio |
| `urgencia/camas.py` | Sistema de camas simulado, cliente HTTP y conector (R5) |
| `urgencia/servicio.py` | Une ambos, con candado y diario en disco |
| `urgencia/api.py`, `panel.html` | API HTTP y panel |
| `urgencia/demo.py` | Día acelerado y exportación del panel |

## Decisiones

- **La clave de idempotencia es de la persona, no del intento.** Se mantiene en los reintentos, mientras
  está pendiente y tras un reinicio. Si camas asignó pero la respuesta se perdió, el reintento recupera
  el mismo box.
- **Quedar pendiente es normal, no excepcional.** Con demora de 0 a 6 s y espera máxima de 3 s, la mitad
  de los intentos vence. Sumando las fallas, un intento fracasa el 60 % de las veces y los tres el
  **21,6 %**. Por eso los pendientes se reintentan solos cada 15 segundos, con una sola alerta.
- **Escalamiento (R4):** la categoría vigente se deriva siempre de la del triage, así que nadie puede
  subir dos veces. «Más del doble» es estricto: a los 240 minutos exactos un C4 no sube.
- **El objetivo de quien escala sigue siendo el de su triage**; escalar no reinicia ni acorta el plazo.
- **Atrasos y escalamientos con su hora exacta:** el motor recorre los vencimientos intermedios, así que
  no dependen de cada cuánto llegan eventos. La saturación se revisa al procesar cada evento (y cada
  15 segundos con reloj real), que es como la calculan los resultados oficiales.
- **Extensiones al contrato de camas:** se agregó `POST /liberar` para devolver el box tras el alta,
  `409 sin_boxes` cuando no queda ninguno y un campo opcional `ocupados`. En la mitad de las fallas
  simuladas el box sí se asigna y solo se pierde la respuesta, que es el caso que exige idempotencia.
- **Atención que choca con un box en uso:** se acepta, porque relata algo que ya ocurrió, y se emite
  `conflicto_box`.
- **Un `event_id` rechazado también queda usado:** reenviarlo cuenta como repetido.
- **Diario:** cada operación se escribe en disco y al reiniciar se repiten. Una línea cortada por una
  caída se descarta.

### Supuestos

- «Esperando en C3» usa la categoría vigente tras el escalamiento, como indica `LEEME.txt`.
- A igual categoría y misma hora de triage, va primero quien llegó antes.
- En los datos oficiales hay boxes que se usan antes del alta anterior: al procesar el día completo eso
  genera 41 alertas `conflicto_box`. La atención se registra igual.
- La demo toma llegadas y triages de los datos oficiales y simula las atenciones según el box que asigna
  el servicio.

## Límites

- No tiene autenticación ni cifrado: por defecto solo escucha en el propio computador.
- Es un solo proceso con el estado en memoria y el diario crece sin compactarse.
- Los avisos funcionan con el panel abierto; no hay SMS, correo ni notificación push.

## Uso de IA

El código, las pruebas, el panel y este documento se escribieron con Claude Code a partir del enunciado.
La primera versión se probó con datos ficticios propios. Al contrastarla con los archivos oficiales
aparecieron dos diferencias, ya corregidas: la hora de las alertas de saturación y las rutas del sistema
de camas simulado.
