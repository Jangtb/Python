"use client";

import { useActionState, useState } from "react";
import { Field, FormStatus, SubmitButton, valueOf } from "@/components/forms/fields";
import { idleState } from "@/lib/action-state";
import { saveProfileAction } from "@/server/actions/content";
import { MediaPicker } from "./MediaPicker";
import { MediaUploader, type MediaItemClient } from "./MediaUploader";
import { RepeatableList, type ListField } from "./RepeatableList";

type Row = Record<string, string | number | boolean | string[]>;

export interface ProfileEditorDefaults {
  name: string;
  headline: string;
  statement: string;
  shortBio: string;
  location: string;
  photoMediaId: string | null;
  metrics: Row[];
  areaYears: Row[];
  projects: Row[];
  methodologies: Row[];
  toolGroups: Row[];
  timeline: Row[];
}

const metricFields: ListField[] = [
  { key: "value", label: "Cifra", placeholder: "30+", hint: "Corta: un número o rango." },
  { key: "label", label: "Descripción", placeholder: "proyectos de datos" },
];

const areaFields: ListField[] = [
  { key: "area", label: "Especialidad", placeholder: "Ingeniería de datos" },
  { key: "years", label: "Años de experiencia", type: "number", hint: "Puedes usar medios años: 2.5" },
];

const projectFields: ListField[] = [
  { key: "title", label: "Nombre del proyecto", placeholder: "Plataforma de datos para reportería regulatoria", wide: true },
  { key: "sector", label: "Sector o tipo de organización", placeholder: "Banca · empresa nacional" },
  { key: "client", label: "Cliente (opcional)", placeholder: "Solo si tienes permiso para nombrarlo", hint: "Si lo dejas vacío, se muestra solo el sector." },
  { key: "period", label: "Periodo", placeholder: "2023 – 2024" },
  { key: "role", label: "Tu rol", placeholder: "Arquitecto de datos líder" },
  { key: "challenge", label: "Desafío", type: "textarea", placeholder: "¿Qué problema tenía la organización?" },
  { key: "approach", label: "Qué hice y cómo", type: "textarea", rows: 4, placeholder: "Tu aporte, el enfoque y las decisiones clave." },
  { key: "results", label: "Resultados", type: "textarea", placeholder: "Qué cambió. Si tienes cifras, mejor: «cierre mensual de 10 a 3 días»." },
  { key: "methodologies", label: "Metodologías", type: "tags", placeholder: "DAMA-DMBOK, Kimball, Scrum", hint: "Separadas por coma." },
  { key: "tools", label: "Herramientas", type: "tags", placeholder: "Azure, Databricks, Power BI", hint: "Separadas por coma." },
  { key: "featured", label: "Destacar en la página principal de Consultoría (se muestran hasta 3)", type: "checkbox" },
];

const methodologyFields: ListField[] = [
  { key: "name", label: "Metodología o marco", placeholder: "DAMA-DMBOK" },
  { key: "description", label: "Cómo la aplicas", type: "textarea", rows: 2, placeholder: "Breve: para qué y cómo la usas." },
];

const toolGroupFields: ListField[] = [
  { key: "category", label: "Categoría", placeholder: "Plataformas cloud" },
  { key: "items", label: "Herramientas", type: "tags", placeholder: "Azure, AWS, GCP", hint: "Separadas por coma." },
];

const timelineFields: ListField[] = [
  { key: "period", label: "Periodo", placeholder: "2021 – hoy" },
  { key: "role", label: "Rol", placeholder: "Arquitecto de datos" },
  { key: "organization", label: "Organización", placeholder: "Empresa o sector" },
  { key: "summary", label: "Descripción breve", type: "textarea", rows: 2 },
];

function SectionTitle({ children, hint }: { children: React.ReactNode; hint?: string }) {
  return (
    <div className="stack stack--sm" style={{ marginTop: "var(--space-5)" }}>
      <h2 className="h3">{children}</h2>
      {hint && <p className="xsmall muted">{hint}</p>}
    </div>
  );
}

export function ProfileEditor({ defaults, media: initialMedia }: { defaults: ProfileEditorDefaults; media: MediaItemClient[] }) {
  const [state, action] = useActionState(saveProfileAction, idleState);
  const [media, setMedia] = useState(initialMedia);
  const [photo, setPhoto] = useState(defaults.photoMediaId);
  const photoItem = media.find((m) => m.id === photo);
  const v = (k: "name" | "headline" | "statement" | "shortBio" | "location") => valueOf(state, k, defaults[k] ?? "");
  return (
    <form action={action} className="form" noValidate>
      <input type="hidden" name="photoMediaId" value={photo ?? ""} />
      <FormStatus state={state} />

      <SectionTitle hint="Se muestra en Consultoría y en Experiencia.">Presentación</SectionTitle>
      <fieldset className="panel stack" style={{ margin: 0 }}>
        <legend className="field__label">Fotografía profesional</legend>
        <div className="cluster" style={{ alignItems: "flex-start" }}>
          {photoItem ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photoItem.url} alt="" style={{ width: 140, aspectRatio: "4/5", objectFit: "cover", borderRadius: 12, border: "1px solid var(--border)" }} />
          ) : (
            <span className="badge badge--pending">Sin fotografía</span>
          )}
          <div className="stack stack--sm">
            <MediaUploader
              label="Subir fotografía"
              onUploaded={(item) => {
                setMedia((m) => [item, ...m]);
                setPhoto(item.id);
              }}
            />
            {photo && (
              <button type="button" className="text-button" onClick={() => setPhoto(null)} style={{ alignSelf: "flex-start" }}>
                Quitar fotografía
              </button>
            )}
          </div>
        </div>
        <details className="disclosure">
          <summary className="text-button">Elegir de la biblioteca ({media.length})</summary>
          <div style={{ marginTop: "0.75rem" }}>
            <MediaPicker items={media} selectedId={photo} onSelect={(m) => setPhoto(m.id)} />
          </div>
        </details>
        <span className="xsmall muted">Formato vertical recomendado (4:5), buena luz y fondo neutro.</span>
      </fieldset>

      <div className="form__row form__row--2">
        <Field id="name" label="Nombre" hint="Como quieres que aparezca públicamente.">
          {(aria) => <input {...aria} name="name" className="input" defaultValue={v("name")} />}
        </Field>
        <Field id="location" label="Ubicación y modalidad" hint="Ej.: Santiago, Chile · remoto y presencial">
          {(aria) => <input {...aria} name="location" className="input" defaultValue={v("location")} />}
        </Field>
      </div>
      <Field id="headline" label="Titular profesional" hint="Ej.: Data & AI Strategy | Architecture | Governance">
        {(aria) => <input {...aria} name="headline" className="input" defaultValue={v("headline")} />}
      </Field>
      <Field id="statement" label="Propuesta de valor" hint="Una o dos frases: qué haces y para quién.">
        {(aria) => <textarea {...aria} name="statement" className="textarea" rows={3} style={{ minHeight: 90 }} defaultValue={v("statement")} />}
      </Field>
      <Field id="shortBio" label="Presentación breve" hint="En primera persona, 2–4 frases sobre tu trayectoria y lo que te motiva.">
        {(aria) => <textarea {...aria} name="shortBio" className="textarea" rows={5} defaultValue={v("shortBio")} />}
      </Field>

      <SectionTitle hint="Banda destacada en Consultoría y Experiencia. Usa cifras reales y verificables.">Cifras clave</SectionTitle>
      <RepeatableList name="metrics" legend="Cifras" itemLabel="Cifra" addLabel="Agregar cifra" max={8} titleKey="label" fields={metricFields} initial={defaults.metrics} description="Ej.: «12+» · «años en tecnología», «30+» · «proyectos», «15» · «organizaciones»." />

      <SectionTitle hint="Se muestran como barras comparables. Puedes agregar las áreas que quieras.">Años por especialidad</SectionTitle>
      <RepeatableList name="areaYears" legend="Especialidades" itemLabel="Especialidad" addLabel="Agregar especialidad" max={12} titleKey="area" fields={areaFields} initial={defaults.areaYears} description="Ej.: Ingeniería de datos, Data Governance, Arquitectura de datos, Análisis de datos, Tecnología en general." />

      <SectionTitle hint="Casos de trabajo: qué hiciste, cómo, con qué y qué resultado tuvo.">Proyectos</SectionTitle>
      <RepeatableList name="projects" legend="Proyectos" itemLabel="Proyecto" addLabel="Agregar proyecto" max={30} titleKey="title" fields={projectFields} initial={defaults.projects} />

      <SectionTitle>Metodologías y marcos de trabajo</SectionTitle>
      <RepeatableList name="methodologies" legend="Metodologías" itemLabel="Metodología" addLabel="Agregar metodología" max={30} titleKey="name" fields={methodologyFields} initial={defaults.methodologies} />

      <SectionTitle hint="Agrúpalas por categoría: nube, plataformas de datos, gobierno, BI, lenguajes…">Herramientas y tecnologías</SectionTitle>
      <RepeatableList name="toolGroups" legend="Grupos de herramientas" itemLabel="Grupo" addLabel="Agregar grupo" max={12} titleKey="category" fields={toolGroupFields} initial={defaults.toolGroups} />

      <SectionTitle>Trayectoria</SectionTitle>
      <RepeatableList name="timeline" legend="Experiencias" itemLabel="Experiencia" addLabel="Agregar experiencia" max={30} titleKey="role" fields={timelineFields} initial={defaults.timeline} />

      <div className="cluster rule-top" style={{ position: "sticky", bottom: 0, background: "var(--bg)", padding: "var(--space-4) 0", zIndex: 5 }}>
        <SubmitButton>Guardar perfil</SubmitButton>
        <span className="xsmall muted">Los cambios se ven al instante en Consultoría y Experiencia.</span>
      </div>
    </form>
  );
}
