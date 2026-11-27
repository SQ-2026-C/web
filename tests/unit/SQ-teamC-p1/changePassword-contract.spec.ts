import { mock } from 'vitest-mock-extended'
import { createHttpError } from '../../../packages/web-client/src/helpers/httpError'
import type { Modal } from '../../../packages/web-pkg/src/composables/piniaStores/modals'
import { useMessages } from '../../../packages/web-pkg/src/composables/piniaStores/messages'
import EditPasswordModal from '../../../packages/web-runtime/src/components/EditPasswordModal.vue'
import {
  defaultComponentMocks,
  defaultPlugins,
  shallowMount
} from '../../../packages/web-test-helpers/src'

describe('POST /v1.0/me/changePassword', () => {
  it('disables confirmation when the required password values are empty', async () => {
    const mocks = defaultComponentMocks()
    const wrapper = shallowMount(EditPasswordModal, {
      props: {
        modal: mock<Modal>()
      },
      global: {
        plugins: defaultPlugins(),
        mocks,
        provide: mocks
      }
    })

    await wrapper.vm.$nextTick()

    expect(wrapper.emitted('update:confirmDisabled')?.[0]).toEqual([true])
  })

  it('disables confirmation when current and new passwords are equal', async () => {
    const mocks = defaultComponentMocks()
    const wrapper = shallowMount(EditPasswordModal, {
      props: {
        modal: mock<Modal>()
      },
      global: {
        plugins: defaultPlugins(),
        mocks,
        provide: mocks
      }
    })
    ;(wrapper.vm as any).currentPassword = 'current-password'
    ;(wrapper.vm as any).newPassword = 'new-password'
    ;(wrapper.vm as any).newPasswordConfirm = 'new-password'
    await wrapper.vm.$nextTick()

    const disabledEvents = wrapper.emitted('update:confirmDisabled') ?? []
    expect(disabledEvents[disabledEvents.length - 1]).toEqual([false])

    ;(wrapper.vm as any).newPassword = 'current-password'
    ;(wrapper.vm as any).newPasswordConfirm = 'current-password'
    await wrapper.vm.$nextTick()

    const updatedDisabledEvents = wrapper.emitted('update:confirmDisabled') ?? []
    expect(updatedDisabledEvents[updatedDisabledEvents.length - 1]).toEqual([true])
  })

  it('calls the password API when both passwords are non-empty and different', async () => {
    const mocks = defaultComponentMocks()
    mocks.$clientService.graphAuthenticated.users.changeOwnPassword.mockResolvedValue(undefined)
    const wrapper = shallowMount(EditPasswordModal, {
      props: {
        modal: mock<Modal>()
      },
      global: {
        plugins: defaultPlugins(),
        mocks,
        provide: mocks
      }
    })
    ;(wrapper.vm as any).currentPassword = 'current-password'
    ;(wrapper.vm as any).newPassword = 'new-password'
    ;(wrapper.vm as any).newPasswordConfirm = 'new-password'

    await wrapper.vm.$nextTick()
    const disabledEvents = wrapper.emitted('update:confirmDisabled') ?? []
    expect(disabledEvents[disabledEvents.length - 1]).toEqual([false])

    await (wrapper.vm as any).onConfirm()

    expect(mocks.$clientService.graphAuthenticated.users.changeOwnPassword).toHaveBeenCalledWith({
      currentPassword: 'current-password',
      newPassword: 'new-password'
    })
    expect(useMessages().showMessage).toHaveBeenCalledWith({
      title: 'Password was changed successfully'
    })
  })

  it('shows an error when the password API returns 400', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const error = createHttpError({
      message: 'Current password is incorrect',
      statusCode: 400,
      xReqId: ''
    })
    const mocks = defaultComponentMocks()
    mocks.$clientService.graphAuthenticated.users.changeOwnPassword.mockRejectedValue(error)
    const wrapper = shallowMount(EditPasswordModal, {
      props: {
        modal: mock<Modal>()
      },
      global: {
        plugins: defaultPlugins(),
        mocks,
        provide: mocks
      }
    })
    ;(wrapper.vm as any).currentPassword = 'current-password'
    ;(wrapper.vm as any).newPassword = 'new-password'
    ;(wrapper.vm as any).newPasswordConfirm = 'new-password'

    await expect((wrapper.vm as any).onConfirm()).rejects.toBe(error)

    expect(useMessages().showErrorMessage).toHaveBeenCalledWith({
      title: 'Failed to change password',
      errors: [error]
    })
  })

  it('shows an error when the identity backend returns 404', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const error = createHttpError({
      message: 'User not found',
      statusCode: 404,
      xReqId: ''
    })
    const mocks = defaultComponentMocks()
    mocks.$clientService.graphAuthenticated.users.changeOwnPassword.mockRejectedValue(error)
    const wrapper = shallowMount(EditPasswordModal, {
      props: {
        modal: mock<Modal>()
      },
      global: {
        plugins: defaultPlugins(),
        mocks,
        provide: mocks
      }
    })
    ;(wrapper.vm as any).currentPassword = 'current-password'
    ;(wrapper.vm as any).newPassword = 'new-password'
    ;(wrapper.vm as any).newPasswordConfirm = 'new-password'

    await expect((wrapper.vm as any).onConfirm()).rejects.toBe(error)

    expect(useMessages().showErrorMessage).toHaveBeenCalledWith({
      title: 'Failed to change password',
      errors: [error]
    })
  })
})
