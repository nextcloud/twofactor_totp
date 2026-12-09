/*
 * SPDX-FileCopyrightText: 2018 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { flushPromises, mount } from '@vue/test-utils'
import { showError } from '@nextcloud/dialogs/toast'
import { confirmPassword } from '@nextcloud/password-confirmation'
import { createPinia, setActivePinia } from 'pinia'

import PersonalTotpSettings from '../../components/PersonalTotpSettings.vue'
import { saveState } from '../../services/StateService.js'
import STATE from '../../state.js'
import { useTotpStore } from '../../store.js'

vi.mock('../../services/StateService.js', () => ({
	saveState: vi.fn(),
}))
vi.mock('@nextcloud/password-confirmation', () => ({
	confirmPassword: vi.fn(),
}))
vi.mock('@nextcloud/dialogs/toast', () => ({
	showError: vi.fn(),
}))

const NcDialogStub = {
	props: ['name'],
	emits: ['submit', 'update:open'],
	template: `<form role="dialog" :aria-label="name" @submit.prevent="$emit('submit')">
		<slot />
		<slot name="actions" />
		<button type="button" aria-label="Close" @click="$emit('update:open', false)" />
	</form>`,
}

const secret = 'JBSWY3DPEHPK3PXP'

describe('PersonalTotpSettings', () => {
	let pinia

	/**
	 * @param {number} totpState initial TOTP state
	 */
	function mountSettings(totpState) {
		useTotpStore().totpState = totpState
		return mount(PersonalTotpSettings, {
			global: {
				plugins: [pinia],
				stubs: { NcDialog: NcDialogStub, VueQrcode: true },
			},
		})
	}

	const getSwitch = (wrapper) => wrapper.find('input[role="switch"]')
	const getDialog = (wrapper) => wrapper.find('[role="dialog"]')
	const getButton = (wrapper, name) => getDialog(wrapper).findAll('button').find((button) => button.text() === name || button.attributes('aria-label') === name)

	/**
	 * @param {object} wrapper mounted settings
	 */
	async function startSetup(wrapper) {
		saveState.mockResolvedValueOnce({ state: STATE.STATE_CREATED, secret, qrUrl: 'otpauth://totp/test' })
		await getSwitch(wrapper).setValue(true)
		await flushPromises()
	}

	beforeEach(() => {
		vi.resetAllMocks()
		confirmPassword.mockResolvedValue()
		pinia = createPinia()
		setActivePinia(pinia)
	})

	it('shows the switch off when TOTP is disabled', () => {
		const wrapper = mountSettings(STATE.STATE_DISABLED)

		expect(wrapper.text()).to.include('Authenticator app')
		expect(getSwitch(wrapper).element.checked).to.be.false
	})

	it('shows the switch on when TOTP is enabled', () => {
		const wrapper = mountSettings(STATE.STATE_ENABLED)

		expect(getSwitch(wrapper).element.checked).to.be.true
	})

	it('opens the setup dialog when switched on', async () => {
		const wrapper = mountSettings(STATE.STATE_DISABLED)
		await startSetup(wrapper)

		expect(confirmPassword).toHaveBeenCalled()
		expect(saveState).toHaveBeenCalledWith({ state: STATE.STATE_CREATED })
		expect(getDialog(wrapper).attributes('aria-label')).to.equal('Set up authenticator app')
		expect(getDialog(wrapper).find('code').text()).to.equal(secret)
		expect(getSwitch(wrapper).element.checked).to.be.true
	})

	it('enables Verify only once a code is entered', async () => {
		const wrapper = mountSettings(STATE.STATE_DISABLED)
		await startSetup(wrapper)

		expect(getButton(wrapper, 'Verify').attributes('disabled')).to.not.be.undefined
		await getDialog(wrapper).find('input').setValue('123456')
		expect(getButton(wrapper, 'Verify').attributes('disabled')).to.be.undefined
	})

	it('discards the setup when Cancel is clicked', async () => {
		const wrapper = mountSettings(STATE.STATE_DISABLED)
		await startSetup(wrapper)

		saveState.mockResolvedValueOnce({ state: STATE.STATE_DISABLED })
		await getButton(wrapper, 'Cancel').trigger('click')
		await flushPromises()

		expect(saveState).toHaveBeenLastCalledWith({ state: STATE.STATE_DISABLED })
		expect(getDialog(wrapper).exists()).to.be.false
		expect(getSwitch(wrapper).element.checked).to.be.false
	})

	it('does nothing when the password confirmation is cancelled', async () => {
		confirmPassword.mockRejectedValue(new Error('cancelled'))
		const wrapper = mountSettings(STATE.STATE_DISABLED)
		await getSwitch(wrapper).setValue(true)
		await flushPromises()

		expect(saveState).not.toHaveBeenCalled()
		expect(getDialog(wrapper).exists()).to.be.false
		expect(getSwitch(wrapper).element.checked).to.be.false
	})

	it('keeps Cancel disabled while the code is being verified', async () => {
		const wrapper = mountSettings(STATE.STATE_DISABLED)
		await startSetup(wrapper)

		saveState.mockReturnValueOnce(new Promise(() => {}))
		await getDialog(wrapper).find('input').setValue('123456')
		await getDialog(wrapper).trigger('submit')
		await flushPromises()

		expect(getButton(wrapper, 'Cancel').attributes('disabled')).to.not.be.undefined
		await getButton(wrapper, 'Cancel').trigger('click')
		expect(saveState).not.toHaveBeenCalledWith({ state: STATE.STATE_DISABLED })
	})

	it('discards the setup when the dialog is closed without verifying', async () => {
		const wrapper = mountSettings(STATE.STATE_DISABLED)
		await startSetup(wrapper)

		saveState.mockResolvedValueOnce({ state: STATE.STATE_DISABLED })
		await getButton(wrapper, 'Close').trigger('click')
		await flushPromises()

		expect(saveState).toHaveBeenLastCalledWith({ state: STATE.STATE_DISABLED })
		expect(getDialog(wrapper).exists()).to.be.false
		expect(getSwitch(wrapper).element.checked).to.be.false
	})

	it('closes the dialog and keeps the switch on after a valid code', async () => {
		const wrapper = mountSettings(STATE.STATE_DISABLED)
		await startSetup(wrapper)

		saveState.mockResolvedValueOnce({ state: STATE.STATE_ENABLED })
		await getDialog(wrapper).find('input').setValue('123456')
		await getDialog(wrapper).trigger('submit')
		await flushPromises()

		expect(saveState).toHaveBeenLastCalledWith({ state: STATE.STATE_ENABLED, code: '123456' })
		expect(getDialog(wrapper).exists()).to.be.false
		expect(getSwitch(wrapper).element.checked).to.be.true
	})

	it('shows an inline error after a wrong code', async () => {
		const wrapper = mountSettings(STATE.STATE_DISABLED)
		await startSetup(wrapper)

		saveState.mockResolvedValueOnce({ state: STATE.STATE_CREATED })
		await getDialog(wrapper).find('input').setValue('000000')
		await getDialog(wrapper).trigger('submit')
		await flushPromises()

		expect(getDialog(wrapper).text()).to.include('Could not verify your key. Please try again')
		expect(showError).not.toHaveBeenCalled()
	})

	it('ignores toggles while a change is still running', async () => {
		confirmPassword.mockReturnValue(new Promise(() => {}))
		const wrapper = mountSettings(STATE.STATE_DISABLED)
		await getSwitch(wrapper).setValue(true)
		await getSwitch(wrapper).setValue(false)

		expect(confirmPassword).toHaveBeenCalledTimes(1)
	})

	it('disables TOTP when switched off', async () => {
		const wrapper = mountSettings(STATE.STATE_ENABLED)
		saveState.mockResolvedValueOnce({ state: STATE.STATE_DISABLED })
		await getSwitch(wrapper).setValue(false)
		await flushPromises()

		expect(saveState).toHaveBeenCalledWith({ state: STATE.STATE_DISABLED })
		expect(getSwitch(wrapper).element.checked).to.be.false
	})

	it('shows an error and restores the switch when the request fails', async () => {
		const wrapper = mountSettings(STATE.STATE_DISABLED)
		saveState.mockRejectedValueOnce(new Error('network'))
		await getSwitch(wrapper).setValue(true)
		await flushPromises()

		expect(showError).toHaveBeenCalledWith('Could not enable TOTP')
		expect(getSwitch(wrapper).element.checked).to.be.false
	})
})
