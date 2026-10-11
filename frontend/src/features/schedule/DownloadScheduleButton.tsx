import { useState } from 'react'
import type { SectionRead } from '@/api/generated'
import { Button } from '@/components/ui/Button'
import { downloadScheduleImage } from './downloadScheduleImage'

export function DownloadScheduleButton({
  sections,
  notes = [],
  title = 'Timetable preview',
  language,
}: {
  sections: SectionRead[]
  notes?: string[]
  title?: string
  language?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const label =
    language === 'ru'
      ? 'Скачать расписание'
      : language === 'kk'
        ? 'Кестені жүктеу'
        : 'Download timetable'
  return (
    <div className="space-y-2">
      <Button
        className="w-full sm:w-auto"
        disabled={busy}
        onClick={() => {
          setBusy(true)
          setError('')
          void downloadScheduleImage(sections, notes, title)
            .catch(() =>
              setError(
                language === 'ru'
                  ? 'Не удалось скачать изображение. Повторите или сделайте скриншот.'
                  : 'Could not download the image. Retry or take a screenshot.',
              ),
            )
            .finally(() => setBusy(false))
        }}
      >
        {busy ? (language === 'ru' ? 'Подготовка изображения…' : 'Preparing image…') : label}
      </Button>
      {error ? (
        <p role="alert" className="text-sm text-[var(--color-danger)]">
          {error}
        </p>
      ) : null}
    </div>
  )
}
