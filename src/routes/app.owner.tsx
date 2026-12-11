import { createFileRoute } from '@tanstack/react-router'
import { OwnerPage } from '../components/app-owner'

export const Route = createFileRoute('/app/owner')({
  component: OwnerPage,
  head: () => ({
    meta: [{ title: 'Owner | Dispatchlet' }, { name: 'robots', content: 'noindex' }],
  }),
})
