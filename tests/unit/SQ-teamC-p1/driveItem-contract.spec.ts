import { computed } from 'vue'
import { flushPromises } from '@vue/test-utils'
import { mock } from 'vitest-mock-extended'
import { useIsMobile } from '../../../packages/design-system/src/composables/useIsMobile'
import type {
  MountPointSpaceResource,
  Resource,
  SpaceResource
} from '../../../packages/web-client/src'
import { graph } from '../../../packages/web-client/src/graph'
import type { DriveItem } from '../../../packages/web-client/src/graph/generated'
import App from '../../../packages/web-app-external/src/App.vue'
import {
  createTestingPinia,
  defaultComponentMocks,
  defaultPlugins,
  shallowMount
} from '../../../packages/web-test-helpers/src'
import { useRequest } from '../../../packages/web-pkg/src/composables/authContext/useRequest'
import { useRoute } from '../../../packages/web-pkg/src/composables/router/useRoute'
import { useSpacesStore } from '../../../packages/web-pkg/src/composables/piniaStores/spaces'

vi.mock('../../../packages/web-pkg/src/composables/authContext/useRequest', () => ({
  useRequest: vi.fn()
}))

vi.mock('../../../packages/web-pkg/src/composables/router/useRoute', () => ({ useRoute: vi.fn() }))

vi.mock('../../../packages/design-system/src/composables/useIsMobile', () => ({
  useIsMobile: vi.fn()
}))

describe('GET /v1beta1/drives/{drive-id}/items/{item-id}', () => {
  const mountApp = (
    space: SpaceResource,
    itemId: string,
    mountPoint?: MountPointSpaceResource
  ) => {
    const pinia = createTestingPinia({
      stubActions: true,
      initialState: {
        auth: { userContextReady: true, guestContextReady: false },
        capabilities: {
          capabilities: {
            files: {
              app_providers: [{ apps_url: '/app/list', enabled: true, open_url: '/app/open' }]
            }
          }
        },
        config: {
          server: 'https://cloud.example',
          options: { editor: { openAsPreview: true } }
        }
      }
    })
    const mocks = {
      ...defaultComponentMocks(),
      $appProviderService: { appNames: ['example-app'] }
    }
    mocks.$route.name = 'external-example-app'
    const getDriveItem = mocks.$clientService.graphAuthenticated.driveItems.getDriveItem
    getDriveItem.mockResolvedValue({ id: itemId } as DriveItem)
    if (mountPoint) {
      vi.mocked(useSpacesStore(pinia).getMountPointForSpace).mockResolvedValue(mountPoint)
    }

    const makeRequest = vi.fn().mockResolvedValue({
      status: 200,
      data: { app_url: 'https://editor.example', method: 'GET' }
    })
    vi.mocked(useRequest).mockReturnValue({ makeRequest } as ReturnType<typeof useRequest>)
    vi.mocked(useRoute).mockReturnValue(computed(() => mocks.$route))
    vi.mocked(useIsMobile).mockReturnValue({
      isMobile: computed(() => false),
      isTablet: computed(() => false)
    })

    const wrapper = shallowMount(App, {
      props: {
        space,
        resource: { id: 'resource-id', fileId: 'file-id' } as Resource,
        isReadOnly: false
      },
      global: {
        plugins: [...defaultPlugins({ pinia: false }), pinia],
        mocks,
        provide: mocks
      }
    })

    return { wrapper, mocks, getDriveItem }
  }

   it('does not call the Graph API for a non-share space', async () => {
    const space = { id: 'project-space-id', type: 'space', driveType: 'project' } as SpaceResource
    const { wrapper, mocks, getDriveItem } = mountApp(space, 'item-id')

    await flushPromises()

    expect(getDriveItem).not.toHaveBeenCalled()
    expect(mocks.$clientService.graphAuthenticated.driveItems.listSharedWithMe).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('returns one DriveItem object from a successful JSON response', async () => {
    const driveId = 'a0ca6a90-a365-4782-871e-d44447bbc668$a0ca6a90-a365-4782-871e-d44447bbc668'
    const itemId = `${driveId}!12345678-1234-4234-8234-123456789abc`
    const expectedDriveItem = { id: itemId, name: 'Shared item' } as DriveItem
    const axiosClient = mock<Parameters<typeof graph>[1]>()
    axiosClient.request.mockResolvedValue({
      status: 200,
      data: expectedDriveItem
    } as Awaited<ReturnType<typeof axiosClient.request>>)

    const result = await graph('https://cloud.example', axiosClient).driveItems.getDriveItem(
      driveId,
      itemId
    )

    expect(axiosClient.request).toHaveBeenCalledOnce()
    expect(result).toBe(expectedDriveItem)
    expect(Array.isArray(result)).toBe(false)
  })

  it('uses the authenticated Graph client with matching share-jail IDs and no body or query', async () => {
    const driveId = 'a0ca6a90-a365-4782-871e-d44447bbc668$a0ca6a90-a365-4782-871e-d44447bbc668'
    const itemId = `${driveId}!12345678-1234-4234-8234-123456789abc`
    const space = { id: 'shared-space-id', type: 'space', driveType: 'share' } as SpaceResource
    const mountPoint = {
      id: itemId,
      driveType: 'mountpoint',
      root: { remoteItem: { id: space.id } }
    } as MountPointSpaceResource
    const { wrapper, mocks, getDriveItem } = mountApp(space, itemId, mountPoint)

    await flushPromises()

    expect(getDriveItem).toHaveBeenCalledExactlyOnceWith(driveId, itemId)
    expect(mocks.$clientService.graphAuthenticated.driveItems.listSharedWithMe).not.toHaveBeenCalled()

    wrapper.unmount()
  })

 
})