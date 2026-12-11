import { describe, expect, it, vi } from 'vitest'
import { operationName, serverEvent } from './serverEvents'

describe('server events', () => {
  it('name each Buffer call by its GraphQL operation', () => {
    expect(operationName('query DispatchletChannels($orgId: OrganizationId!) { channels }')).toBe(
      'DispatchletChannels',
    )
    expect(operationName('mutation DispatchletIdea($input: CreateIdeaInput!) {}')).toBe(
      'DispatchletIdea',
    )
    expect(operationName('{ account { id } }')).toBe('unnamed')
  })
})

it('sends a product milestone on the opaque account with its original timestamp', async () => {
  vi.stubEnv('CONVEX_CLOUD_URL', 'https://amiable-mosquito-364.convex.cloud')
  const fetcher = vi.fn().mockResolvedValue(new Response('', { status: 200 }))
  vi.stubGlobal('fetch', fetcher)
  try {
    await serverEvent(
      'signed_up',
      { analytics_version: 2, is_internal: false },
      'account:opaque-id',
      1700000000000,
    )
    const body = JSON.parse(fetcher.mock.calls[0]![1].body)
    expect(body.distinct_id).toBe('account:opaque-id')
    expect(body.timestamp).toBe('2023-11-14T22:13:20.000Z')
    expect(body.properties).toMatchObject({
      environment: 'production',
      $geoip_disable: true,
      $process_person_profile: true,
    })
    expect(JSON.stringify(body)).not.toContain('@')
  } finally {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  }
})
