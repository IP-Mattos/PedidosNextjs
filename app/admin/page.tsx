import { cookies } from 'next/headers'
import { notFound } from 'next/navigation'
import { ADMIN_COOKIE, verifySessionToken } from '@/lib/auth'
import { getDb } from '@/lib/db'

export const dynamic = 'force-dynamic'

const TIME_ZONE = 'America/Montevideo'
const RANGE_DAYS = 30

type Row = Record<string, unknown>
type SessionEvent = { name: string; at: string; props: Record<string, unknown> }

const formatDateTime = (value: unknown) =>
  new Date(String(value)).toLocaleString('es-UY', {
    timeZone: TIME_ZONE,
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })

const formatTime = (value: unknown) =>
  new Date(String(value)).toLocaleTimeString('es-UY', { timeZone: TIME_ZONE, hour: '2-digit', minute: '2-digit', second: '2-digit' })

const place = (row: Row) => [row.city, row.region, row.country].filter(Boolean).join(', ') || 'Desconocido'

const EVENT_LABELS: Record<string, string> = {
  'Page View': 'Entró a la página',
  'Order Validated': 'Generó el pedido',
  'PDF Downloaded': 'Descargó el PDF',
  'Validation Failed': 'Faltaron datos',
  'Form Reset': 'Borró el formulario'
}

const describeProps = (props: Record<string, unknown>) =>
  Object.entries(props)
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(' · ')

const loadDashboard = async () => {
  const db = await getDb()
  if (!db) return null

  const [summary, daily, locations, devices, sessions] = (await Promise.all([
    db`
      SELECT
        COUNT(DISTINCT visitor_id) AS visitors,
        COUNT(DISTINCT session_id) AS sessions,
        COUNT(*) FILTER (WHERE name = 'Page View') AS views,
        COUNT(*) FILTER (WHERE name = 'Order Validated') AS orders,
        COUNT(*) FILTER (WHERE name = 'PDF Downloaded') AS pdfs
      FROM events
      WHERE created_at > now() - make_interval(days => ${RANGE_DAYS})`,
    db`
      SELECT
        to_char(local_day, 'DD/MM') AS day,
        COUNT(DISTINCT visitor_id) AS visitors,
        COUNT(*) FILTER (WHERE name = 'PDF Downloaded') AS pdfs
      FROM (
        SELECT (created_at AT TIME ZONE ${TIME_ZONE})::date AS local_day, visitor_id, name
        FROM events
        WHERE created_at > now() - interval '14 days'
      ) AS recent
      GROUP BY local_day
      ORDER BY local_day DESC`,
    db`
      SELECT city, region, country, COUNT(DISTINCT visitor_id) AS visitors
      FROM events
      WHERE created_at > now() - make_interval(days => ${RANGE_DAYS})
      GROUP BY city, region, country
      ORDER BY visitors DESC
      LIMIT 10`,
    db`
      SELECT device, os, browser, COUNT(DISTINCT visitor_id) AS visitors
      FROM events
      WHERE created_at > now() - make_interval(days => ${RANGE_DAYS})
      GROUP BY device, os, browser
      ORDER BY visitors DESC
      LIMIT 10`,
    db`
      SELECT
        session_id,
        visitor_id,
        MIN(created_at) AS started_at,
        (ARRAY_AGG(city ORDER BY created_at))[1] AS city,
        (ARRAY_AGG(region ORDER BY created_at))[1] AS region,
        (ARRAY_AGG(country ORDER BY created_at))[1] AS country,
        (ARRAY_AGG(device ORDER BY created_at))[1] AS device,
        (ARRAY_AGG(os ORDER BY created_at))[1] AS os,
        (ARRAY_AGG(browser ORDER BY created_at))[1] AS browser,
        (ARRAY_AGG(referrer ORDER BY created_at))[1] AS referrer,
        JSON_AGG(JSON_BUILD_OBJECT('name', name, 'at', created_at, 'props', props) ORDER BY created_at) AS events
      FROM events
      WHERE created_at > now() - make_interval(days => ${RANGE_DAYS})
      GROUP BY session_id, visitor_id
      ORDER BY MAX(created_at) DESC
      LIMIT 50`
  ])) as Row[][]

  return { summary: summary[0] ?? {}, daily, locations, devices, sessions }
}

const Card = ({ label, value }: { label: string; value: unknown }) => (
  <div className='rounded-lg bg-white p-4 shadow-sm'>
    <p className='text-xs uppercase text-gray-500'>{label}</p>
    <p className='text-2xl font-bold'>{String(value ?? 0)}</p>
  </div>
)

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className='rounded-lg bg-white p-4 shadow-sm'>
    <h2 className='mb-3 font-semibold'>{title}</h2>
    {children}
  </section>
)

export default async function AdminPage() {
  // Defense in depth: the middleware already hides this route.
  if (!(await verifySessionToken(cookies().get(ADMIN_COOKIE)?.value))) notFound()

  const data = await loadDashboard()

  return (
    <main className='mx-auto max-w-5xl space-y-6 p-6'>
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
          <div className='grid grid-cols-2 gap-3 md:grid-cols-5'>
            <Card label='Visitantes' value={data.summary.visitors} />
            <Card label='Visitas' value={data.summary.sessions} />
            <Card label='Páginas vistas' value={data.summary.views} />
            <Card label='Pedidos generados' value={data.summary.orders} />
            <Card label='PDFs descargados' value={data.summary.pdfs} />
          </div>

          <div className='grid gap-6 md:grid-cols-3'>
            <Section title='Por día (14 días)'>
              <table className='w-full text-sm'>
                <thead className='text-left text-gray-500'>
                  <tr>
                    <th>Día</th>
                    <th>Visitantes</th>
                    <th>PDFs</th>
                  </tr>
                </thead>
                <tbody>
                  {data.daily.map((row) => (
                    <tr key={String(row.day)}>
                      <td>{String(row.day)}</td>
                      <td>{String(row.visitors)}</td>
                      <td>{String(row.pdfs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>

            <Section title='Desde dónde'>
              <ul className='space-y-1 text-sm'>
                {data.locations.map((row, i) => (
                  <li key={i} className='flex justify-between gap-2'>
                    <span>{place(row)}</span>
                    <span className='font-medium'>{String(row.visitors)}</span>
                  </li>
                ))}
              </ul>
            </Section>

            <Section title='Dispositivos'>
              <ul className='space-y-1 text-sm'>
                {data.devices.map((row, i) => (
                  <li key={i} className='flex justify-between gap-2'>
                    <span>
                      {String(row.device)} · {String(row.os)} · {String(row.browser)}
                    </span>
                    <span className='font-medium'>{String(row.visitors)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          </div>

          <Section title='Últimas visitas'>
            {data.sessions.length === 0 && <p className='text-sm text-gray-500'>Todavía no hay visitas registradas.</p>}
            <ul className='divide-y'>
              {data.sessions.map((session) => {
                const events = session.events as SessionEvent[]
                return (
                  <li key={String(session.session_id)} className='py-3 text-sm'>
                    <div className='flex flex-wrap items-baseline justify-between gap-2'>
                      <span className='font-medium'>
                        Visitante {String(session.visitor_id).slice(0, 6)} · {place(session)}
                      </span>
                      <span className='text-gray-500'>{formatDateTime(session.started_at)}</span>
                    </div>
                    <p className='text-gray-500'>
                      {String(session.device)} · {String(session.os)} · {String(session.browser)}
                      {session.referrer ? ` · llegó desde ${String(session.referrer)}` : ''}
                    </p>
                    <ol className='mt-1 space-y-0.5 border-l-2 border-gray-200 pl-3'>
                      {events.map((event, i) => (
                        <li key={i}>
                          <span className='text-gray-500'>{formatTime(event.at)}</span> {EVENT_LABELS[event.name] ?? event.name}
                          {Object.keys(event.props ?? {}).length > 0 && (
                            <span className='text-gray-400'> — {describeProps(event.props)}</span>
                          )}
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
