import { flushPromises } from '@vue/test-utils'
import { mock } from 'vitest-mock-extended'
import { createHttpError } from '../../../packages/web-client/src/helpers/httpError'
import type { SpaceResource } from '../../../packages/web-client/src/helpers/space/types'
import { useMessages } from '../../../packages/web-pkg/src/composables/piniaStores/messages'
import { useSpacesStore } from '../../../packages/web-pkg/src/composables/piniaStores/spaces'
import Spaces from '../../../packages/web-app-admin-settings/src/views/Spaces.vue'
import {
  defaultComponentMocks,
  defaultPlugins,
  shallowMount
} from '../../../packages/web-test-helpers/src'

describe('GET /v1beta1/drives', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('requests project drives through the authenticated Graph client', async () => {
    const mocks = defaultComponentMocks()
    mocks.$clientService.graphAuthenticated.drives.listAllDrives.mockResolvedValue([])

    const wrapper = shallowMount(Spaces, {
      global: {
        plugins: defaultPlugins(),
        mocks,
        provide: mocks
      }
    })

    await flushPromises()

    expect(mocks.$clientService.graphAuthenticated.drives.listAllDrives).toHaveBeenCalledWith(
      {
        orderBy: 'name asc',
        filter: 'driveType eq project',
        expand: 'root($expand=permissions)'
      },
      expect.objectContaining({ signal: expect.anything() })
    )

    wrapper.unmount()
  })

  it('stores the returned drives after a successful response', async () => {
    const spaces = [
      mock<SpaceResource>({ id: 'drive-1', name: 'Project One', driveType: 'project' })
    ]
    const mocks = defaultComponentMocks()
    mocks.$clientService.graphAuthenticated.drives.listAllDrives.mockResolvedValue(spaces)

    const wrapper = shallowMount(Spaces, {
      global: {
        plugins: defaultPlugins({ piniaOptions: { stubActions: false } }),
        mocks,
        provide: mocks
      }
    })

    await flushPromises()

    expect(useSpacesStore().allProjectSpaces).toEqual(spaces)
    expect(useMessages().showErrorMessage).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it.each([
    ['an invalid OData query', 'Invalid OData query'],
    ['an unsupported order-by field', 'Unsupported order-by field']
  ])('shows an error when the request fails with 400 for %s', async (_cause, message) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const error = createHttpError({ message, statusCode: 400, xReqId: '' })
    const mocks = defaultComponentMocks()
    mocks.$clientService.graphAuthenticated.drives.listAllDrives.mockRejectedValue(error)

    const wrapper = shallowMount(Spaces, {
      global: {
        plugins: defaultPlugins(),
        mocks,
        provide: mocks
      }
    })

    await flushPromises()

    expect(useMessages().showErrorMessage).toHaveBeenCalledWith({
      title: 'Failed to load spaces',
      errors: [error]
    })
    expect(consoleError).toHaveBeenCalledWith(error)

    wrapper.unmount()
  })
})
