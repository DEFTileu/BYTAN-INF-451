import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

import { AuthLayout } from '@/components/AuthLayout'
import { RegisterForm } from '@/features/auth/RegisterForm'
import { LOGIN_PATH } from '@/routes/paths'

export function RegisterPage() {
  return (
    <AuthLayout
      title="Create your BYTAN account"
      panelHeadline="Your semester, checked before you commit."
      subtitle="Register with your email to start comparing courses and building your schedule."
      footer={
        <>
          Already have an account?{' '}
          <Link
            to={LOGIN_PATH}
            className="group inline-flex items-center gap-1 font-medium text-[var(--color-primary)] underline underline-offset-4"
          >
            Log in
            <ArrowRight
              className="size-3.5 transition-transform duration-300 ease-fluid group-hover:translate-x-0.5"
              strokeWidth={2}
              aria-hidden="true"
            />
          </Link>
        </>
      }
    >
      <RegisterForm />
    </AuthLayout>
  )
}
