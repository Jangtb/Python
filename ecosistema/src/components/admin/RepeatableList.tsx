"use client";

import { useId, useState } from "react";

/**
 * Editor genérico de listas (cifras, proyectos, metodologías…).
 * Cada fila es un panel con sus campos; se pueden agregar, quitar y
 * reordenar. El valor viaja al servidor como JSON en un campo oculto.
 */

export type FieldType = "text" | "textarea" | "number" | "tags" | "checkbox";

export interface ListField {
  key: string;
  label: string;
  type?: FieldType;
  placeholder?: string;
  hint?: string;
  /** Ocupa todo el ancho de la fila. */
  wide?: boolean;
  rows?: number;
}

type Row = Record<string, string | number | boolean | string[]>;

function emptyRow(fields: ListField[]): Row {
  return Object.fromEntries(
    fields.map((f) => [f.key, f.type === "tags" ? [] : f.type === "checkbox" ? false : f.type === "number" ? 0 : ""]),
  );
}

function TagsInput({ id, value, onChange, placeholder, describedBy }: { id: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string; describedBy?: string }) {
  // Se edita como texto separado por comas; se conserva el texto mientras se escribe.
  const [text, setText] = useState(value.join(", "));
  return (
    <input
      id={id}
      className="input"
      value={text}
      placeholder={placeholder}
      aria-describedby={describedBy}
      onChange={(e) => {
        setText(e.target.value);
        onChange(
          e.target.value
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean),
        );
      }}
    />
  );
}

export function RepeatableList({
  name,
  legend,
  description,
  fields,
  initial,
  itemLabel,
  addLabel,
  max,
  titleKey,
}: {
  name: string;
  legend: string;
  description?: string;
  fields: ListField[];
  initial: Row[];
  itemLabel: string;
  addLabel: string;
  max: number;
  /** Campo que se usa como título de cada fila. */
  titleKey?: string;
}) {
  const uid = useId();
  const [rows, setRows] = useState<Row[]>(initial);
  const [keys, setKeys] = useState<number[]>(() => initial.map((_, i) => i));
  const [nextKey, setNextKey] = useState(initial.length);

  const update = (i: number, key: string, value: Row[string]) => setRows((r) => r.map((row, n) => (n === i ? { ...row, [key]: value } : row)));
  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= rows.length) return;
    const swap = <T,>(list: T[]) => {
      const copy = [...list];
      [copy[i], copy[j]] = [copy[j]!, copy[i]!];
      return copy;
    };
    setRows(swap);
    setKeys(swap);
  };
  const remove = (i: number) => {
    setRows((r) => r.filter((_, n) => n !== i));
    setKeys((k) => k.filter((_, n) => n !== i));
  };
  const add = () => {
    setRows((r) => [...r, emptyRow(fields)]);
    setKeys((k) => [...k, nextKey]);
    setNextKey((n) => n + 1);
  };

  return (
    <fieldset className="panel stack repeatable" style={{ margin: 0 }}>
      <legend className="field__label">{legend}</legend>
      {description && <p className="xsmall muted">{description}</p>}
      <input type="hidden" name={name} value={JSON.stringify(rows)} />

      {rows.length === 0 && <p className="xsmall muted">Aún no hay elementos. No se mostrará esta sección en el sitio hasta que agregues al menos uno.</p>}

      <ol role="list" className="repeatable__list">
        {rows.map((row, i) => {
          const title = (titleKey && String(row[titleKey] ?? "").trim()) || `${itemLabel} ${i + 1}`;
          return (
            <li key={keys[i]} className="repeatable__item">
              <div className="repeatable__head">
                <strong className="small">{title}</strong>
                <div className="cluster" style={{ ["--cluster-gap" as string]: "0.25rem" }}>
                  <button type="button" className="editor-tool" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Subir ${title}`}>
                    ↑
                  </button>
                  <button type="button" className="editor-tool" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Bajar ${title}`}>
                    ↓
                  </button>
                  <button type="button" className="editor-tool repeatable__remove" onClick={() => remove(i)} aria-label={`Quitar ${title}`}>
                    Quitar
                  </button>
                </div>
              </div>
              <div className="repeatable__fields">
                {fields.map((f) => {
                  const id = `${uid}-${keys[i]}-${f.key}`;
                  const hintId = f.hint ? `${id}-hint` : undefined;
                  const value = row[f.key];
                  if (f.type === "checkbox") {
                    return (
                      <label key={f.key} className="check" style={{ gridColumn: "1 / -1" }}>
                        <input type="checkbox" checked={Boolean(value)} onChange={(e) => update(i, f.key, e.target.checked)} />
                        <span>{f.label}</span>
                      </label>
                    );
                  }
                  return (
                    <div key={f.key} className="field" style={f.wide || f.type === "textarea" ? { gridColumn: "1 / -1" } : undefined}>
                      <label htmlFor={id} className="field__label">
                        {f.label}
                      </label>
                      {f.type === "textarea" ? (
                        <textarea
                          id={id}
                          className="textarea"
                          rows={f.rows ?? 3}
                          style={{ minHeight: 80 }}
                          value={String(value ?? "")}
                          placeholder={f.placeholder}
                          aria-describedby={hintId}
                          onChange={(e) => update(i, f.key, e.target.value)}
                        />
                      ) : f.type === "tags" ? (
                        <TagsInput id={id} value={(value as string[]) ?? []} placeholder={f.placeholder} describedBy={hintId} onChange={(v) => update(i, f.key, v)} />
                      ) : (
                        <input
                          id={id}
                          className="input"
                          type={f.type === "number" ? "number" : "text"}
                          min={f.type === "number" ? 0 : undefined}
                          step={f.type === "number" ? 0.5 : undefined}
                          inputMode={f.type === "number" ? "decimal" : undefined}
                          value={f.type === "number" ? String(value ?? 0) : String(value ?? "")}
                          placeholder={f.placeholder}
                          aria-describedby={hintId}
                          onChange={(e) => update(i, f.key, f.type === "number" ? Number(e.target.value) : e.target.value)}
                        />
                      )}
                      {f.hint && (
                        <span id={hintId} className="field__hint">
                          {f.hint}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>

      {rows.length < max ? (
        <button type="button" className="btn btn--sm btn--secondary" onClick={add} style={{ alignSelf: "flex-start" }}>
          + {addLabel}
        </button>
      ) : (
        <p className="xsmall muted">Alcanzaste el máximo de {max}.</p>
      )}
    </fieldset>
  );
}
