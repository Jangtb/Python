"use client";

import { useActionState, useState } from "react";
import { Field, FormStatus, SubmitButton, valueOf } from "@/components/forms/fields";
import { idleState } from "@/lib/action-state";
import { saveProfileAction } from "@/server/actions/content";
import { MediaPicker } from "./MediaPicker";
import { MediaUploader, type MediaItemClient } from "./MediaUploader";

export interface ProfileEditorDefaults {
  name: string;
  headline: string;
  statement: string;
  shortBio: string;
  location: string;
  photoMediaId: string | null;
  stack: string;
  timeline: string;
}

export function ProfileEditor({ defaults, media: initialMedia }: { defaults: ProfileEditorDefaults; media: MediaItemClient[] }) {
  const [state, action] = useActionState(saveProfileAction, idleState);
  const [media, setMedia] = useState(initialMedia);
  const [photo, setPhoto] = useState(defaults.photoMediaId);
  const photoItem = media.find((m) => m.id === photo);
  const v = (k: keyof ProfileEditorDefaults) => valueOf(state, k, (defaults[k] as string) ?? "");
  return (
    <form action={action} className="form" noValidate>
      <input type="hidden" name="photoMediaId" value={photo ?? ""} />
      <FormStatus state={state} />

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
      <Field id="stack" label="Plataformas y herramientas" hint="Separadas por coma. Incluye solo las respaldadas por tu experiencia.">
        {(aria) => <input {...aria} name="stack" className="input" defaultValue={v("stack")} />}
      </Field>
      <Field id="timeline" label="Trayectoria" hint="Una experiencia por línea: Periodo | Rol | Organización | Descripción breve">
        {(aria) => <textarea {...aria} name="timeline" className="textarea" rows={6} defaultValue={v("timeline")} placeholder="2021 – hoy | Arquitecto de datos | Empresa | Lideré la plataforma de datos…" />}
      </Field>
      <div>
        <SubmitButton>Guardar perfil</SubmitButton>
      </div>
    </form>
  );
}
