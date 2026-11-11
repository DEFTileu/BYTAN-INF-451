export type ProfileTab = 'profile' | 'transcript' | 'account' | 'studies'

export function ProfileDialog({ open }: { open: boolean; onClose: () => void; initialTab?: ProfileTab }) {
  if (!open) return null
  return <div role="dialog">Profile — owned by the profile agent</div>
}
