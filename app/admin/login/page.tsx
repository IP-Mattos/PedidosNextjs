export default function AdminLoginPage({ searchParams }: { searchParams: { error?: string } }) {
  return (
    <main className='flex min-h-screen items-center justify-center p-6'>
      <form method='POST' action='/api/admin/login' className='w-full max-w-sm rounded-lg bg-white p-6 shadow'>
        <h1 className='mb-4 text-lg font-bold'>Acceso</h1>
        <label htmlFor='password' className='mb-1 block text-sm text-gray-600'>
          Contraseña
        </label>
        <input
          id='password'
          name='password'
          type='password'
          required
          autoFocus
          autoComplete='current-password'
          className='mb-3 w-full rounded-md border border-gray-300 p-2'
        />
        {searchParams.error && <p className='mb-3 text-sm text-red-600'>Contraseña incorrecta.</p>}
        <label className='mb-4 flex items-center gap-2 text-sm text-gray-600'>
          <input type='checkbox' name='remember' defaultChecked className='rounded border-gray-300' />
          Mantener la sesión iniciada
        </label>
        <button type='submit' className='w-full rounded-md bg-blue-500 p-2 text-white hover:bg-blue-600'>
          Entrar
        </button>
      </form>
    </main>
  )
}
