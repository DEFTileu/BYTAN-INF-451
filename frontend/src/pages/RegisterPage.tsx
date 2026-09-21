import { Link } from 'react-router-dom'

import { AuthLayout } from '@/components/AuthLayout'
import { RegisterForm } from '@/features/auth/RegisterForm'
import { LOGIN_PATH } from '@/routes/paths'

export function RegisterPage() {
  return (
    <AuthLayout
      title="Create your BYTAN account"
      subtitle="Register with your email to start comparing courses and building your schedule."
      footer={
        <>
          Already have an account?{' '}
          <Link to={LOGIN_PATH} className="text-[var(--color-primary)] underline">
            Log in
          </Link>
        </>
      }
    >
      <RegisterForm />
    </AuthLayout>
  )
}
