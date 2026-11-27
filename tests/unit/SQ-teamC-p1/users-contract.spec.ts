import { flushPromises } from '@vue/test-utils'
import { mock } from 'vitest-mock-extended'
import { createHttpError } from '../../../packages/web-client/src/helpers/httpError'
import type { Application } from '../../../packages/web-client/src/graph/generated'
import { useMessages } from '../../../packages/web-pkg/src/composables/piniaStores/messages'
import Users from '../../../packages/web-app-admin-settings/src/views/Users.vue'
import {
  defaultComponentMocks,
  defaultPlugins,
  shallowMount
} from '../../../packages/web-test-helpers/src'

describe('GET /v1.0/users?$expand=appRoleAssignments', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const mountUsers = (userListRequiresFilter = false, usersRequestError?: Error) => {
    const mocks = defaultComponentMocks()
    if (usersRequestError) {
      mocks.$clientService.graphAuthenticated.users.listUsers.mockRejectedValue(usersRequestError)
    } else {
      mocks.$clientService.graphAuthenticated.users.listUsers.mockResolvedValue([])
    }
    mocks.$clientService.graphAuthenticated.groups.listGroups.mockResolvedValue([])
    mocks.$clientService.graphAuthenticated.applications.listApplications.mockResolvedValue([
      mock<Application>({ id: 'application-id', appRoles: [] })
    ])

    const wrapper = shallowMount(Users, {
      global: {
        plugins: defaultPlugins({
          piniaOptions: {
            configState: { options: { userListRequiresFilter } }
          }
        }),
        mocks,
        provide: mocks
      }
    })

    return { mocks, wrapper }
  }

  it('does not request users when a required filter is missing', async () => {
    const { mocks, wrapper } = mountUsers(true)

    await flushPromises()

    expect(mocks.$clientService.graphAuthenticated.users.listUsers).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('requests users with appRoleAssignments when the request can proceed', async () => {
    const { mocks, wrapper } = mountUsers()

    await flushPromises()

    expect(mocks.$clientService.graphAuthenticated.users.listUsers).toHaveBeenCalledWith(
      expect.objectContaining({
        orderBy: ['displayName'],
        expand: ['appRoleAssignments']
      }),
      expect.objectContaining({ signal: expect.anything() })
    )

    wrapper.unmount()
  })

  it('shows an error when the request fails with 400 for invalid OData', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const error = createHttpError({
      message: 'Invalid OData query',
      statusCode: 400,
      xReqId: ''
    })
    const { wrapper } = mountUsers(false, error)

    await flushPromises()

    expect(useMessages().showErrorMessage).toHaveBeenCalledWith({
      title: 'Failed to load users',
      errors: [error]
    })

    wrapper.unmount()
  })
})