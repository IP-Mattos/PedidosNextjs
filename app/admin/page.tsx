import Link from 'next/link'
import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { ADMIN_COOKIE, verifySessionToken } from '@/lib/auth'
import { getDb } from '@/lib/db'

export const dynamic = 'force-dynamic'

const TIME_ZONE = 'America/Montevideo'
const RANGE_DAYS = 30

type Row = Record<string, unknown>
type SessionEvent = { name: string; at: string; props: Record<string, unknown> }

const str = (value: unknown) => (value === null || value === undefined || value === '' ? '—' : String(value))

const formatDateTime = (value: unknown) =>
  new Date(String(value)).toLocaleString('es-UY', {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })

const formatTime = (value: unknown) =>
  new Date(String(value)).toLocaleTimeString('es-UY', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })

const formatDuration = (seconds: unknown) => {
  const total = Math.round(Number(seconds) || 0)
  const minutes = Math.floor(total / 60)
  return minutes > 0 ? `${minutes} min ${total % 60} s` : `${total} s`
}

const place = (row: Row) => [row.city, row.region, row.country].filter(Boolean).join(', ') || 'Desconocido'

const EVENT_LABELS: Record<string, string> = {
  'Page View': 'Entró a la página',
  'Page Exit': 'Salió / cambió de pestaña',
  Click: 'Clic',
  'Field Filled': 'Completó campo',
  'Field Changed': 'Cambió opción',
  'JS Error': 'Error de JavaScript',
  'Order Validated': 'Generó el pedido',
  'PDF Downloaded': 'Descargó el PDF',
  'Validation Failed': 'Faltaron datos',
  'Form Reset': 'Borró el formulario'
}

const EVENT_COLORS: Record<string, string> = {
  'Order Validated': 'text-green-700',
  'PDF Downloaded': 'text-green-700',
  'Validation Failed': 'text-orange-600',
  'JS Error': 'text-red-600',
  'Form Reset': 'text-orange-600'
}

const describeProps = (props: Record<string, unknown> | null | undefined) =>
  Object.entries(props ?? {})
    .filter(([, value]) => value !== null && value !== '')
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(' · ')

const loadDashboard = async (visitor: string | null) => {
  const db = await getDb()
  if (!db) return null

  const [summary, daily, hourly, locations, networks, devices, sources, actions, sessions] = (await Promise.all([
    db`
      SELECT
        COUNT(DISTINCT visitor_id) AS visitors,
        COUNT(DISTINCT session_id) AS sessions,
        COUNT(*) FILTER (WHERE name = 'Page View') AS views,
        COUNT(*) FILTER (WHERE name = 'Order Validated') AS orders,
        COUNT(*) FILTER (WHERE name = 'PDF Downloaded') AS pdfs,
        COUNT(*) FILTER (WHERE name = 'Validation Failed') AS failed,
        COUNT(*) FILTER (WHERE name = 'JS Error') AS errors,
        ROUND(AVG((props->>'seconds')::numeric) FILTER (WHERE name = 'Page Exit')) AS avg_seconds
      FROM events
      WHERE created_at > now() - make_interval(days => ${RANGE_DAYS})`,
    db`
      SELECT
        to_char(local_day, 'Dy DD/MM') AS day,
        COUNT(DISTINCT visitor_id) AS visitors,
        COUNT(DISTINCT session_id) AS sessions,
        COUNT(*) FILTER (WHERE name = 'Order Validated') AS orders,
        COUNT(*) FILTER (WHERE name = 'PDF Downloaded') AS pdfs
      FROM (
        SELECT (created_at AT TIME ZONE ${TIME_ZONE})::date AS local_day, visitor_id, session_id, name
        FROM events
        WHERE created_at > now() - interval '14 days'
      ) AS recent
      GROUP BY local_day
      ORDER BY local_day DESC`,
    db`
      SELECT local_hour AS hour, COUNT(DISTINCT session_id) AS sessions
      FROM (
        SELECT EXTRACT(HOUR FROM created_at AT TIME ZONE ${TIME_ZONE})::int AS local_hour, session_id
        FROM events
        WHERE created_at > now() - make_interval(days => ${RANGE_DAYS})
      ) AS recent
      GROUP BY local_hour
      ORDER BY local_hour`,
    db`
      SELECT city, region, country, postal_code, COUNT(DISTINCT visitor_id) AS visitors, COUNT(DISTINCT session_id) AS sessions
      FROM events
      WHERE created_at > now() - make_interval(days => ${RANGE_DAYS})
      GROUP BY city, region, country, postal_code
      ORDER BY visitors DESC
      LIMIT 20`,
    db`
      SELECT COALESCE(network, 'Desconocida') AS network, COUNT(DISTINCT visitor_id) AS visitors
      FROM events
      WHERE created_at > now() - make_interval(days => ${RANGE_DAYS})
      GROUP BY 1
      ORDER BY visitors DESC
      LIMIT 15`,
    db`
      SELECT device, os, browser, context->>'deviceModel' AS model, context->>'screen' AS screen,
        COUNT(DISTINCT visitor_id) AS visitors
      FROM events
      WHERE created_at > now() - make_interval(days => ${RANGE_DAYS}) AND name = 'Page View'
      GROUP BY device, os, browser, context->>'deviceModel', context->>'screen'
      ORDER BY visitors DESC
      LIMIT 20`,
    db`
      SELECT COALESCE(context->>'utm_source', NULLIF(referrer, ''), 'Directo') AS source, COUNT(DISTINCT session_id) AS sessions
      FROM events
      WHERE created_at > now() - make_interval(days => ${RANGE_DAYS}) AND name = 'Page View'
      GROUP BY 1
      ORDER BY sessions DESC
      LIMIT 15`,
    db`
      SELECT name, COALESCE(props->>'target', props->>'field', props->>'fields', props->>'message') AS detail, COUNT(*) AS total
      FROM events
      WHERE created_at > now() - make_interval(days => ${RANGE_DAYS}) AND name NOT IN ('Page View', 'Page Exit')
      GROUP BY 1, 2
      ORDER BY total DESC
      LIMIT 25`,
    db`
      WITH session_rows AS (
        SELECT
          session_id,
          visitor_id,
          MIN(created_at) AS started_at,
          MAX(created_at) AS last_at,
          COUNT(*) AS event_count,
          (ARRAY_AGG(ip ORDER BY created_at))[1] AS ip,
          (ARRAY_AGG(network ORDER BY created_at) FILTER (WHERE network IS NOT NULL))[1] AS network,
          (ARRAY_AGG(network_range ORDER BY created_at) FILTER (WHERE network_range IS NOT NULL))[1] AS network_range,
          (ARRAY_AGG(city ORDER BY created_at))[1] AS city,
          (ARRAY_AGG(region ORDER BY created_at))[1] AS region,
          (ARRAY_AGG(country ORDER BY created_at))[1] AS country,
          (ARRAY_AGG(postal_code ORDER BY created_at))[1] AS postal_code,
          (ARRAY_AGG(latitude ORDER BY created_at))[1] AS latitude,
          (ARRAY_AGG(longitude ORDER BY created_at))[1] AS longitude,
          (ARRAY_AGG(device ORDER BY created_at))[1] AS device,
          (ARRAY_AGG(os ORDER BY created_at))[1] AS os,
          (ARRAY_AGG(browser ORDER BY created_at))[1] AS browser,
          (ARRAY_AGG(user_agent ORDER BY created_at))[1] AS user_agent,
          (ARRAY_AGG(referrer ORDER BY created_at))[1] AS referrer,
          (ARRAY_AGG(context ORDER BY created_at))[1] AS context,
          JSON_AGG(JSON_BUILD_OBJECT('name', name, 'at', created_at, 'props', props) ORDER BY created_at) AS events
        FROM events
        WHERE created_at > now() - make_interval(days => ${RANGE_DAYS})
          AND (${visitor}::text IS NULL OR visitor_id = ${visitor})
        GROUP BY session_id, visitor_id
      ),
      visitor_rows AS (
        SELECT visitor_id, COUNT(DISTINCT session_id) AS total_visits, MIN(created_at) AS first_seen
        FROM events
        GROUP BY visitor_id
      )
      SELECT s.*, v.total_visits, v.first_seen
      FROM session_rows s
      JOIN visitor_rows v USING (visitor_id)
      ORDER BY s.last_at DESC
      LIMIT 100`
  ])) as Row[][]

  return { summary: summary[0] ?? {}, daily, hourly, locations, networks, devices, sources, actions, sessions }
}

const Card = ({ label, value }: { label: string; value: unknown }) => (
  <div className='rounded-lg bg-white p-4 shadow-sm'>
    <p className='text-xs uppercase text-gray-500'>{label}</p>
    <p className='text-2xl font-bold'>{str(value ?? 0)}</p>
  </div>
)

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className='rounded-lg bg-white p-4 shadow-sm'>
    <h2 className='mb-3 font-semibold'>{title}</h2>
    {children}
  </section>
)

const CountList = ({ rows, label, count }: { rows: Row[]; label: (row: Row) => string; count: string }) => (
  <ul className='space-y-1 text-sm'>
    {rows.length === 0 && <li className='text-gray-500'>Sin datos.</li>}
    {rows.map((row, i) => (
      <li key={i} className='flex justify-between gap-3'>
        <span className='break-all'>{label(row)}</span>
        <span className='font-medium'>{str(row[count])}</span>
      </li>
    ))}
  </ul>
)

const Detail = ({ label, value }: { label: string; value: React.ReactNode }) => (
  <div>
    <dt className='text-xs text-gray-500'>{label}</dt>
    <dd className='break-all'>{value}</dd>
  </div>
)

export default async function AdminPage({ searchParams }: { searchParams: { visitor?: string } }) {
  // Defense in depth: the middleware already hides this route.
  if (!(await verifySessionToken(cookies().get(ADMIN_COOKIE)?.value))) notFound()

  const visitor = typeof searchParams.visitor === 'string' && searchParams.visitor ? searchParams.visitor.slice(0, 64) : null
  const data = await loadDashboard(visitor)

  return (
    <main className='mx-auto max-w-6xl space-y-6 p-6'>
      <header className='flex items-center justify-between'>
        <h1 className='text-xl font-bold'>Visitas y uso (últimos {RANGE_DAYS} días)</h1>
        <form method='POST' action='/api/admin/logout'>
          <button className='text-sm text-gray-500 hover:text-gray-800'>Cerrar sesión</button>
        </form>
      </header>

      {!data ? (
        <p className='rounded-lg bg-yellow-50 p-4 text-yellow-800'>No hay base de datos conectada (falta DATABASE_URL).</p>
      ) : (
        <>
          <div className='grid grid-cols-2 gap-3 md:grid-cols-4'>
            <Card label='Visitantes' value={data.summary.visitors} />
            <Card label='Visitas' value={data.summary.sessions} />
            <Card label='Páginas vistas' value={data.summary.views} />
            <Card label='Tiempo promedio' value={formatDuration(data.summary.avg_seconds)} />
            <Card label='Pedidos generados' value={data.summary.orders} />
            <Card label='PDFs descargados' value={data.summary.pdfs} />
            <Card label='Faltaron datos' value={data.summary.failed} />
            <Card label='Errores' value={data.summary.errors} />
          </div>

          <div className='grid gap-6 md:grid-cols-2'>
            <Section title='Por día (14 días)'>
              <table className='w-full text-sm'>
                <thead className='text-left text-gray-500'>
                  <tr>
                    <th>Día</th>
                    <th>Visitantes</th>
                    <th>Visitas</th>
                    <th>Pedidos</th>
                    <th>PDFs</th>
                  </tr>
                </thead>
                <tbody>
                  {data.daily.map((row) => (
                    <tr key={String(row.day)}>
                      <td>{str(row.day)}</td>
                      <td>{str(row.visitors)}</td>
                      <td>{str(row.sessions)}</td>
                      <td>{str(row.orders)}</td>
                      <td>{str(row.pdfs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>

            <Section title='Por hora del día (visitas)'>
              <CountList rows={data.hourly} label={(row) => `${String(row.hour).padStart(2, '0')}:00`} count='sessions' />
            </Section>

            <Section title='Desde dónde'>
              <CountList
                rows={data.locations}
                label={(row) => `${place(row)}${row.postal_code ? ` (CP ${String(row.postal_code)})` : ''}`}
                count='visitors'
              />
            </Section>

            <Section title='Red / proveedor de internet'>
              <CountList rows={data.networks} label={(row) => str(row.network)} count='visitors' />
            </Section>

            <Section title='Dispositivos'>
              <CountList
                rows={data.devices}
                label={(row) =>
                  [row.device, row.model, row.os, row.browser, row.screen].filter(Boolean).map(String).join(' · ')
                }
                count='visitors'
              />
            </Section>

            <Section title='Cómo llegaron'>
              <CountList rows={data.sources} label={(row) => str(row.source)} count='sessions' />
            </Section>

            <Section title='Qué hacen (acciones más comunes)'>
              <CountList
                rows={data.actions}
                label={(row) => `${EVENT_LABELS[String(row.name)] ?? str(row.name)}${row.detail ? `: ${String(row.detail)}` : ''}`}
                count='total'
              />
            </Section>
          </div>

          <Section title={visitor ? `Visitas del visitante ${visitor.slice(0, 8)}` : 'Últimas visitas (detalle completo)'}>
            {visitor && (
              <Link href='/admin' className='mb-3 inline-block text-sm text-blue-600 hover:underline'>
                ← Ver todos los visitantes
              </Link>
            )}
            {data.sessions.length === 0 && <p className='text-sm text-gray-500'>Todavía no hay visitas registradas.</p>}
            <ul className='space-y-4'>
              {data.sessions.map((session) => {
                const events = session.events as SessionEvent[]
                const context = (session.context ?? {}) as Record<string, unknown>
                const seconds = (new Date(String(session.last_at)).getTime() - new Date(String(session.started_at)).getTime()) / 1000
                const mapUrl =
                  session.latitude && session.longitude
                    ? `https://www.google.com/maps?q=${String(session.latitude)},${String(session.longitude)}`
                    : null
                return (
                  <li key={String(session.session_id)} className='rounded-md border border-gray-200 p-3 text-sm'>
                    <div className='flex flex-wrap items-baseline justify-between gap-2'>
                      <Link
                        href={`/admin?visitor=${encodeURIComponent(String(session.visitor_id))}`}
                        className='font-semibold text-blue-700 hover:underline'
                      >
                        Visitante {String(session.visitor_id).slice(0, 8)} · visita {str(session.total_visits)} en total
                      </Link>
                      <span className='text-gray-500'>
                        {formatDateTime(session.started_at)} · duró {formatDuration(seconds)} · {str(session.event_count)} eventos
                      </span>
                    </div>

                    <dl className='mt-2 grid grid-cols-2 gap-x-4 gap-y-1 md:grid-cols-4'>
                      <Detail label='IP' value={str(session.ip)} />
                      <Detail label='Red / proveedor' value={str(session.network)} />
                      <Detail label='Rango de la red' value={str(session.network_range)} />
                      <Detail
                        label='Ubicación'
                        value={
                          <>
                            {place(session)}
                            {session.postal_code ? ` · CP ${String(session.postal_code)}` : ''}
                            {mapUrl && (
                              <>
                                {' '}
                                <a href={mapUrl} target='_blank' rel='noreferrer' className='text-blue-600 hover:underline'>
                                  (mapa)
                                </a>
                              </>
                            )}
                          </>
                        }
                      />
                      <Detail label='Primera vez' value={formatDateTime(session.first_seen)} />
                      <Detail label='Llegó desde' value={str(session.referrer ?? context.utm_source)} />
                      <Detail
                        label='Dispositivo'
                        value={[session.device, context.deviceModel, session.os, context.platformVersion, session.browser]
                          .filter(Boolean)
                          .map(String)
                          .join(' · ')}
                      />
                      <Detail label='Pantalla / ventana' value={`${str(context.screen)} / ${str(context.viewport)} @${str(context.pixelRatio)}x`} />
                      <Detail label='Idioma / zona' value={`${str(context.language)} / ${str(context.timezone)}`} />
                      <Detail
                        label='Conexión / equipo'
                        value={`${context.connectionType ? `${String(context.connectionType)} · ` : ''}${str(context.connection)} ${context.downlinkMbps ? `${String(context.downlinkMbps)} Mbps` : ''} · ${str(context.cpuCores)} núcleos · ${str(context.deviceMemoryGb)} GB`}
                      />
                      <Detail
                        label='Otros'
                        value={`táctil: ${str(context.touch)} · tema: ${str(context.colorScheme)} · app instalada: ${str(context.installedApp)}`}
                      />
                      <Detail label='URL' value={str(context.url)} />
                    </dl>
                    <p className='mt-1 break-all text-xs text-gray-400'>{str(session.user_agent)}</p>

                    <ol className='mt-2 space-y-0.5 border-l-2 border-gray-200 pl-3'>
                      {events.map((event, i) => (
                        <li key={i} className={EVENT_COLORS[event.name] ?? ''}>
                          <span className='text-gray-500'>{formatTime(event.at)}</span> {EVENT_LABELS[event.name] ?? event.name}
                          {describeProps(event.props) && <span className='text-gray-500'> — {describeProps(event.props)}</span>}
                        </li>
                      ))}
                    </ol>
                  </li>
                )
              })}
            </ul>
          </Section>
        </>
      )}
    </main>
  )
}
