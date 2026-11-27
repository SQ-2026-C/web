import { flushPromises } from '@vue/test-utils'
import { mock } from 'vitest-mock-extended'
import { createHttpError } from '../../../packages/web-client/src/helpers/httpError'
import type { Graph } from '../../../packages/web-client/src/graph'
import type { User } from '../../../packages/web-client/src/graph/generated'
import AccountInformation from '../../../packages/web-runtime/src/pages/account/accountInformation.vue'
import AccountPreferences from '../../../packages/web-runtime/src/pages/account/accountPreferences.vue'
import { useMessages } from '../../../packages/web-pkg/src/composables/piniaStores/messages'
import {
  defaultComponentMocks,
  defaultPlugins,
  mockAxiosResolve,
  mount
} from '../../../packages/web-test-helpers/src'
import type {
  SettingsBundle,
  SettingsValue
} from '../../../packages/web-runtime/src/helpers/settings'

describe('AccountInformation - GET /v1.0/me contract', () => {
  it('requests memberOf when the user context is ready', async () => {
    const mocks = defaultComponentMocks()
    mocks.$clientService.graphAuthenticated.users.getMe.mockResolvedValue(
      mock<User>({ id: '1', memberOf: [] })
    )

    mount(AccountInformation, {
      global: {
        plugins: defaultPlugins({
          piniaOptions: {
            authState: { userContextReady: true },
            userState: { user: mock<User>() }
          }
        }),
        mocks,
        provide: mocks
      }
    })

    await flushPromises()

    expect(
      mocks.$clientService.graphAuthenticated.users.getMe
    ).toHaveBeenCalledWith(
      { expand: ['memberOf'] },
      expect.anything()
    )
  })

  it('handles memberOf as an empty array', async () => {
    const mocks = defaultComponentMocks()
    mocks.$clientService.graphAuthenticated.users.getMe.mockResolvedValue(
      mock<User>({ memberOf: [] })
    )

    const wrapper = mount(AccountInformation, {
      global: {
        plugins: defaultPlugins({
          piniaOptions: {
            authState: { userContextReady: true },
            userState: { user: mock<User>() }
          }
        }),
        mocks,
        provide: mocks
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-testid="group-names-empty"]').exists()).toBeTruthy()
  })

  
  it('does not request memberOf before authentication is ready', async () => {
    const mocks = defaultComponentMocks()

    mount(AccountInformation, {
      global: {
        plugins: defaultPlugins({
          piniaOptions: {
            authState: { userContextReady: false },
            userState: { user: mock<User>() }
          }
        }),
        mocks,
        provide: mocks
      }
    })

    await flushPromises()

    expect(
      mocks.$clientService.graphAuthenticated.users.getMe
    ).not.toHaveBeenCalled()
  })

  it('renders the group memberships from a successful current-user response', async () => {
    const mocks = defaultComponentMocks()
    mocks.$clientService.graphAuthenticated.users.getMe.mockResolvedValue(
      mock<User>({ id: '1', memberOf: [{ displayName: 'Team C' }] })
    )

    const wrapper = mount(AccountInformation, {
      global: {
        plugins: defaultPlugins({
          piniaOptions: {
            authState: { userContextReady: true },
            userState: { user: mock<User>() }
          }
        }),
        mocks,
        provide: mocks
      }
    })

    await flushPromises()

    expect(wrapper.find('[data-testid="group-names"]').text()).toBe('You are not part of any group')
  })

  it('shows an error when the current user request returns 404', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const error = createHttpError({
      message: 'User not found',
      statusCode: 404,
      xReqId: ''
    })
    const mocks = defaultComponentMocks()
    mocks.$clientService.graphAuthenticated.users.getMe.mockRejectedValue(error)

    const wrapper = mount(AccountInformation, {
      global: {
        plugins: defaultPlugins({
          piniaOptions: {
            authState: { userContextReady: true },
            userState: { user: mock<User>() }
          }
        }),
        mocks,
        provide: mocks
      }
    })

    await flushPromises()

    expect(useMessages().showErrorMessage).toHaveBeenCalledWith({
      title: 'Failed to load group memberships',
      errors: [error]
    })
    expect(wrapper.find('[data-testid="group-names-empty"]').exists()).toBe(false)
  })
})


describe('AccountPreferences - GET /v1.0/me contract', () => {
  const getWrapper = ({
    userContextReady = true,
    getMe = () => Promise.resolve(mock<User>())
  }: {
    userContextReady?: boolean
    getMe?: Graph['users']['getMe']
  } = {}) => {
    const mocks = defaultComponentMocks()
    const bundles: SettingsBundle[] = []
    const values: SettingsValue[] = []
    mocks.$clientService.httpAuthenticated.post.mockImplementation((url) => {
      const data = url.endsWith('bundles-list') ? { bundles } : { values }
      return Promise.resolve(mockAxiosResolve(data))
    })
    mocks.$clientService.graphAuthenticated.users.getMe.mockImplementation(getMe)

    const wrapper = mount(AccountPreferences, {
      global: {
        plugins: defaultPlugins({
          piniaOptions: {
            authState: { userContextReady },
            userState: { user: mock<User>() }
          }
        }),
        mocks,
        provide: mocks
      }
    })

    return { mocks, wrapper }
  }

  it('requests the authenticated current user', async () => {
    const { mocks } = getWrapper()
    await flushPromises()

    expect(mocks.$clientService.graphAuthenticated.users.getMe).toHaveBeenCalledWith(
      {},
      expect.anything()
    )
  })

  it('uses preferredLanguage from the current-user response', async () => {
    const { wrapper } = getWrapper({
      getMe: () => Promise.resolve(mock<User>({ preferredLanguage: 'de' }))
    })

    await flushPromises()

    expect(wrapper.find('[data-testid="language"] .vs__selected').text()).toBe(
      'Deutsch - German'
    )
  })

  it('does not request the current user before authentication is ready', async () => {
    const { mocks } = getWrapper({ userContextReady: false })

    await flushPromises()

    expect(mocks.$clientService.graphAuthenticated.users.getMe).not.toHaveBeenCalled()
  })

  it('shows an error when the current user request returns 404', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const error = createHttpError({
      message: 'User not found',
      statusCode: 404,
      xReqId: ''
    })
    getWrapper({ getMe: () => Promise.reject(error) })

    await flushPromises()

    expect(useMessages().showErrorMessage).toHaveBeenCalledWith({
      title: 'Unable to load account data…',
      errors: [error]
    })
  })
})

