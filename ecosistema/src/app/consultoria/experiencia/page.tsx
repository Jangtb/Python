import Link from "next/link";
import type { Metadata } from "next";
import { focusAreas } from "@/content/consulting";
import { getProfile } from "@/server/services/profile";
import { AreaYearsChart, MethodologyList, MetricsBand, ProjectCase, ToolGroups } from "@/components/consulting/ProfileSections";
import { CtaBand, PageHero, Provisional, SectionHead } from "@/components/ui/primitives";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "Experiencia y enfoque profesional",
  description: "Proyectos, metodologías y herramientas en arquitectura, ingeniería y gobierno de datos, calidad, análisis y estrategia tecnológica.",
  path: "/consultoria/experiencia",
});

export const dynamic = "force-dynamic";

/**
 * Experiencia: cifras, años por especialidad, proyectos, metodologías,
 * herramientas y trayectoria. Todo se edita en /admin/perfil; las secciones
 * vacías no se muestran (salvo la trayectoria, que indica que está pendiente).
 */
export default async function ExperiencePage() {
  const profile = await getProfile();
  const isProvisional = (field: string) => profile.provisional.includes(field);
  const timelinePending = isProvisional("timeline");
  const hasToolGroups = profile.toolGroups.length > 0;

  return (
    <>
      <PageHero
        eyebrow="Consultoría"
        title="Experiencia y enfoque"
        lead="Una trayectoria construida entre la arquitectura, la ingeniería y el gobierno de datos, con un mismo hilo conductor: que los datos sirvan para decidir mejor."
        breadcrumbs={[{ name: "Consultoría", href: "/consultoria" }, { name: "Experiencia" }]}
      >
        {profile.projects.length > 0 && (
          <nav aria-label="Secciones de la página" className="chip-nav">
            <a href="#proyectos" className="chip">
              Proyectos
            </a>
            {profile.methodologies.length > 0 && (
              <a href="#metodologias" className="chip">
                Metodologías
              </a>
            )}
            <a href="#herramientas" className="chip">
              Herramientas
            </a>
            <a href="#trayectoria" className="chip">
              Trayectoria
            </a>
          </nav>
        )}
      </PageHero>

      {profile.metrics.length > 0 && (
        <section className="section section--tight" aria-label="Cifras clave">
          <div className="container">
            <MetricsBand metrics={profile.metrics} />
          </div>
        </section>
      )}

      {profile.areaYears.length > 0 && (
        <section className="section section--white section--bordered" aria-labelledby="especialidades">
          <div className="container split">
            <div className="stack">
              <span className="eyebrow">Especialidades</span>
              <h2 id="especialidades" className="h2">
                Años de experiencia por área.
              </h2>
            </div>
            <AreaYearsChart items={profile.areaYears} />
          </div>
        </section>
      )}

      {profile.projects.length > 0 && (
        <section className="section" aria-labelledby="proyectos" id="proyectos-seccion">
          <div className="container">
            <SectionHead id="proyectos" eyebrow="Proyectos" title="Qué hice, cómo y con qué resultado." lead="Una selección de proyectos. Por confidencialidad, algunos clientes se describen por su sector." />
            <div className="project-list">
              {profile.projects.map((p, i) => (
                <ProjectCase key={`${p.title}-${i}`} project={p} index={i} />
              ))}
            </div>
          </div>
        </section>
      )}

      {profile.methodologies.length > 0 && (
        <section className="section section--white section--bordered" aria-labelledby="metodologias">
          <div className="container">
            <SectionHead id="metodologias" eyebrow="Metodologías" title="Marcos de trabajo que aplico." />
            <MethodologyList items={profile.methodologies} />
          </div>
        </section>
      )}

      <section className="section" aria-labelledby="herramientas">
        <div className="container">
          <SectionHead id="herramientas" eyebrow="Plataformas y herramientas" title="Tecnología al servicio del problema." lead="Las herramientas se eligen según el contexto de cada organización." />
          {hasToolGroups ? (
            <ToolGroups groups={profile.toolGroups} />
          ) : (
            <div className="stack">
              <div className="cluster">
                {profile.stack.map((s) => (
                  <span key={s} className="chip">
                    {s}
                  </span>
                ))}
              </div>
              {isProvisional("stack") && <p className="xsmall muted">Lista provisional: confirmar solo tecnologías respaldadas por experiencia real.</p>}
            </div>
          )}
        </div>
      </section>

      <section className="section section--white section--bordered" aria-labelledby="capacidades">
        <div className="container">
          <SectionHead id="capacidades" eyebrow="Capacidades" title="Áreas de experiencia." />
          <div className="principles">
            {focusAreas.map((f) => (
              <div key={f.name} className="principle">
                <h3 className="h4">{f.name}</h3>
                <p>{f.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section" aria-labelledby="trayectoria">
        <div className="container split">
          <div className="stack">
            <span className="eyebrow">Trayectoria</span>
            <h2 id="trayectoria" className="h2">
              Del dato técnico a la decisión de negocio.
            </h2>
            {timelinePending && (
              <div className="alert alert--warning">
                <div>
                  <strong>Contenido provisional</strong>
                  La trayectoria se completa en el panel de administración (Perfil profesional). No se publican cargos, organizaciones ni logros sin confirmar.
                </div>
              </div>
            )}
          </div>
          <ol role="list" className="timeline">
            {profile.timeline.map((t, i) => (
              <li key={i} className="timeline__item stack stack--sm">
                <span className="mono muted">
                  <Provisional when={timelinePending}>{t.period}</Provisional>
                </span>
                <h3 className="h4">
                  <Provisional when={timelinePending}>{[t.role, t.organization].filter(Boolean).join(" · ")}</Provisional>
                </h3>
                {t.summary && <p className="small muted">{t.summary}</p>}
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section section--tight">
        <div className="container">
          <CtaBand title="¿Tu organización enfrenta un desafío parecido?" text="Cuéntame el contexto y conversemos sobre cómo abordarlo.">
            <Link href="/contacto?tipo=consultoria" className="btn btn--light btn--lg">
              Conversemos
            </Link>
          </CtaBand>
        </div>
      </section>
    </>
  );
}
