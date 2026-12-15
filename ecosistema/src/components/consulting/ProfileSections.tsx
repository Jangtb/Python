import Link from "next/link";
import type { AreaYears, Methodology, Metric, Project, ToolGroup } from "@/server/services/profile";

/** Cifras clave: banda de datos destacados. */
export function MetricsBand({ metrics, dark = false }: { metrics: Metric[]; dark?: boolean }) {
  if (!metrics.length) return null;
  return (
    <ul role="list" className={`facts${dark ? " facts--dark" : ""}`} aria-label="Cifras clave" style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {metrics.map((m, i) => (
        <li key={`${m.label}-${i}`} className="fact">
          <span className="fact__value" style={{ display: "block" }}>
            {m.value}
          </span>
          <span className="fact__label" style={{ display: "block" }}>
            {m.label}
          </span>
        </li>
      ))}
    </ul>
  );
}

const yearsText = (n: number) => `${Number.isInteger(n) ? n : n.toFixed(1).replace(".", ",")} ${n === 1 ? "año" : "años"}`;

/** Años por especialidad: barras comparables (la mayor ocupa el 100 %). */
export function AreaYearsChart({ items }: { items: AreaYears[] }) {
  if (!items.length) return null;
  const max = Math.max(...items.map((i) => i.years), 1);
  return (
    <ul role="list" className="years-chart">
      {items.map((item, i) => (
        <li key={`${item.area}-${i}`} className="years-chart__row">
          <span className="years-chart__label">{item.area}</span>
          <span className="years-chart__track" aria-hidden="true">
            <span className="years-chart__bar" style={{ width: `${Math.max(4, (item.years / max) * 100)}%` }} />
          </span>
          <span className="years-chart__value">{yearsText(item.years)}</span>
        </li>
      ))}
    </ul>
  );
}

export function projectAnchor(index: number) {
  return `proyecto-${index + 1}`;
}

function TagList({ label, items }: { label: string; items: string[] }) {
  if (!items.length) return null;
  return (
    <div className="stack stack--sm">
      <span className="eyebrow eyebrow--plain">{label}</span>
      <ul role="list" className="cluster" style={{ ["--cluster-gap" as string]: "0.4rem" }}>
        {items.map((t) => (
          <li key={t} className="tag">
            {t}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Caso de proyecto completo (página Experiencia). */
export function ProjectCase({ project, index }: { project: Project; index: number }) {
  const meta = [project.client || project.sector, project.client ? project.sector : "", project.period].filter(Boolean);
  return (
    <article id={projectAnchor(index)} className="project-case" aria-labelledby={`${projectAnchor(index)}-title`}>
      <header className="stack stack--sm">
        <div className="card__meta">
          {meta.length > 0 && <span>{meta.join(" · ")}</span>}
          {project.featured && <span className="badge badge--accent">Destacado</span>}
        </div>
        <h3 id={`${projectAnchor(index)}-title`} className="h3">
          {project.title}
        </h3>
        {project.role && <p className="small muted">Rol: {project.role}</p>}
      </header>
      <div className="project-case__body">
        {project.challenge && (
          <section>
            <h4 className="eyebrow eyebrow--plain">Desafío</h4>
            <p className="thread-body small">{project.challenge}</p>
          </section>
        )}
        {project.approach && (
          <section>
            <h4 className="eyebrow eyebrow--plain">Qué hice y cómo</h4>
            <p className="thread-body small">{project.approach}</p>
          </section>
        )}
        {project.results && (
          <section className="project-case__results">
            <h4 className="eyebrow eyebrow--plain">Resultados</h4>
            <p className="thread-body small">{project.results}</p>
          </section>
        )}
      </div>
      {(project.methodologies.length > 0 || project.tools.length > 0) && (
        <footer className="project-case__tags">
          <TagList label="Metodologías" items={project.methodologies} />
          <TagList label="Herramientas" items={project.tools} />
        </footer>
      )}
    </article>
  );
}

/** Tarjeta compacta (página principal de Consultoría). */
export function ProjectTeaser({ project, index }: { project: Project; index: number }) {
  const summary = project.results || project.challenge || project.approach;
  return (
    <article className="card card--interactive" style={{ height: "100%" }}>
      <span className="card__meta">{[project.client || project.sector, project.period].filter(Boolean).join(" · ")}</span>
      <h3 className="h4">
        <Link href={`/consultoria/experiencia#${projectAnchor(index)}`} className="card__link">
          {project.title}
        </Link>
      </h3>
      {summary && <p className="small muted article-card__excerpt">{summary}</p>}
      {project.tools.length > 0 && <p className="xsmall muted card__foot">{project.tools.slice(0, 5).join(" · ")}</p>}
    </article>
  );
}

export function MethodologyList({ items }: { items: Methodology[] }) {
  if (!items.length) return null;
  return (
    <div className="principles methodology-list">
      {items.map((m, i) => (
        <div key={`${m.name}-${i}`} className="principle">
          <h3 className="h4">{m.name}</h3>
          {m.description && <p>{m.description}</p>}
        </div>
      ))}
    </div>
  );
}

export function ToolGroups({ groups }: { groups: ToolGroup[] }) {
  if (!groups.length) return null;
  return (
    <dl className="tool-groups">
      {groups.map((g, i) => (
        <div key={`${g.category}-${i}`} className="tool-groups__row">
          <dt className="eyebrow eyebrow--plain">{g.category}</dt>
          <dd className="cluster" style={{ ["--cluster-gap" as string]: "0.4rem" }}>
            {g.items.map((t) => (
              <span key={t} className="chip">
                {t}
              </span>
            ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}
