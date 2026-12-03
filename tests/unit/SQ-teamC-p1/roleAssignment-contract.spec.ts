import { flushPromises } from '@vue/test-utils'
import { mock } from 'vitest-mock-extended'
import { createHttpError } from '../../../packages/web-client/src/helpers/httpError'
import EditPanel from '../../../packages/web-app-admin-settings/src/components/Users/SideBar/EditPanel.vue'
import type { AppRole, AppRoleAssignment, User } from '../../../packages/web-client/src/graph/generated'
import CompareSaveDialog from '../../../packages/web-pkg/src/components/SideBar/CompareSaveDialog.vue'
import type { AuthServiceInterface } from '../../../packages/web-pkg/src/composables/authContext/useAuthService'
import {
  defaultComponentMocks,
  defaultPlugins,
  shallowMount
} from '../../../packages/web-test-helpers/src'
import { OcSelect } from '../../../packages/design-system/src/components'
import { useMessages } from '../../../packages/web-pkg/src/composables/piniaStores/messages'

describe('POST /v1.0/users/{user-id}/appRoleAssignments', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('does not create an assignment when the role has not changed', async () => {
    const { mocks, wrapper } = getWrapper()

    await wrapper.find('form').trigger('submit')
    await flushPromises()

    expect(
      mocks.$clientService.graphAuthenticated.users.createUserAppRoleAssignment
    ).not.toHaveBeenCalled()

    wrapper.unmount()
  })

  it('sends the selected role for the user through the authenticated client', async () => {
    const { mocks, wrapper, user } = getWrapper()
    const createAssignment =
      mocks.$clientService.graphAuthenticated.users.createUserAppRoleAssignment
    createAssignment.mockResolvedValue({
      id: '55555555-5555-4555-8555-555555555555',
      appRoleId: '44444444-4444-4444-8444-444444444444',
      principalId: user.id,
      principalType: 'User',
      resourceId: '11111111-1111-4111-8111-111111111111'
    } as AppRoleAssignment)

    wrapper
      .findComponent(OcSelect)
      .vm.$emit(
        'update:modelValue',
        {
          id: '44444444-4444-4444-8444-444444444444',
          displayName: 'Admin'
        } as AppRole
      )
    await wrapper.vm.$nextTick()
    mocks.$clientService.graphAuthenticated.users.getUser.mockResolvedValue({
      ...user,
      appRoleAssignments: [
        {
          appRoleId: '44444444-4444-4444-8444-444444444444',
          principalId: user.id,
          resourceId: '11111111-1111-4111-8111-111111111111'
        } as AppRoleAssignment
      ]
    } as User)

    wrapper.findComponent(CompareSaveDialog).vm.$emit('confirm')
    await flushPromises()

    expect(createAssignment).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222', {
      appRoleId: '44444444-4444-4444-8444-444444444444',
      resourceId: '11111111-1111-4111-8111-111111111111',
      principalId: '22222222-2222-4222-8222-222222222222'
    })
    expect(createAssignment).toHaveBeenCalledTimes(1)
    expect(
      mocks.$clientService.graphAuthenticated.users.getUser
    ).toHaveBeenCalledWith('22222222-2222-4222-8222-222222222222')

    wrapper.unmount()
  })

  it('shows an error when the role service denies the assignment with 403', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const error = createHttpError({
      message: 'Forbidden',
      statusCode: 403,
      xReqId: ''
    })
    const { mocks, wrapper, user } = getWrapper()
    mocks.$clientService.graphAuthenticated.users.createUserAppRoleAssignment.mockRejectedValue(
      error
    )
    mocks.$clientService.graphAuthenticated.users.getUser.mockResolvedValue(user)

    wrapper
      .findComponent(OcSelect)
      .vm.$emit(
        'update:modelValue',
        {
          id: '44444444-4444-4444-8444-444444444444',
          displayName: 'Admin'
        } as AppRole
      )
    await wrapper.vm.$nextTick()

    wrapper.findComponent(CompareSaveDialog).vm.$emit('confirm')
    await flushPromises()

    expect(useMessages().showErrorMessage).toHaveBeenCalledWith({
      title: 'Failed to edit user',
      errors: [error]
    })

    wrapper.unmount()
  })
})

function getWrapper() {
  const mocks = {
    ...defaultComponentMocks(),
    $authService: mock<AuthServiceInterface>()
  }
  const user = {
    id: '22222222-2222-4222-8222-222222222222',
    displayName: 'Jan User',
    mail: 'jan@example.com',
    onPremisesSamAccountName: 'jan',
    passwordProfile: { password: '' },
    drive: { quota: {} },
    memberOf: [],
    appRoleAssignments: [
      {
        appRoleId: '33333333-3333-4333-8333-333333333333',
        principalId: '22222222-2222-4222-8222-222222222222',
        resourceId: '11111111-1111-4111-8111-111111111111'
      } as AppRoleAssignment
    ]
  } as User

  const wrapper = shallowMount(EditPanel, {
    props: {
      user,
      roles: [
        {
          id: '44444444-4444-4444-8444-444444444444',
          displayName: 'Admin'
        } as AppRole
      ],
      groups: [],
      applicationId: '11111111-1111-4111-8111-111111111111'
    },
    global: {
      plugins: defaultPlugins(),
      mocks,
      provide: mocks
    }
  })

  return { mocks, user, wrapper }
}