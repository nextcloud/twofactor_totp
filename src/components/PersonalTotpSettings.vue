<!--
  - SPDX-FileCopyrightText: 2018 Nextcloud GmbH and Nextcloud contributors
  - SPDX-License-Identifier: AGPL-3.0-or-later
-->

<script setup>
import QR from '@chenfengyuan/vue-qrcode'
import { showError } from '@nextcloud/dialogs/toast'
import { t } from '@nextcloud/l10n'
import { confirmPassword } from '@nextcloud/password-confirmation'
import { ref } from 'vue'
import NcButton from '@nextcloud/vue/components/NcButton'
import NcDialog from '@nextcloud/vue/components/NcDialog'
import NcFormBox from '@nextcloud/vue/components/NcFormBox'
import NcFormBoxSwitch from '@nextcloud/vue/components/NcFormBoxSwitch'
import NcLoadingIcon from '@nextcloud/vue/components/NcLoadingIcon'
import NcTextField from '@nextcloud/vue/components/NcTextField'
import Logger from '../logger.js'
import state from '../state.js'
import { useTotpStore } from '../store.js'

import '@nextcloud/password-confirmation/style.css'

const totpStore = useTotpStore()

const loading = ref(false)
const loadingConfirmation = ref(false)
const enabled = ref(totpStore.totpState === state.STATE_ENABLED)
const secret = ref('')
const qrUrl = ref('')
const confirmation = ref('')
const confirmationError = ref('')

// Split around the placeholder so the secret can be rendered in monospace without v-html
// TRANSLATORS {secret} is replaced by the TOTP secret key; keep the placeholder unchanged
const [secretTextBefore, secretTextAfter] = t('twofactor_totp', 'Your secret is {secret}. Enter it manually, or scan the QR code with an authenticator app.').split('{secret}')

/**
 * Start the setup or disable TOTP, depending on the new switch state
 *
 * @param {boolean} value the new switch state
 */
async function toggleEnabled(value) {
	if (loading.value) {
		// Ignore event
		Logger.debug('still loading -> ignoring event')
		return
	}

	// Not disabled while loading, so the switch keeps focus
	loading.value = true
	enabled.value = value

	try {
		await confirmPassword()
	} catch {
		enabled.value = !value
		loading.value = false
		return
	}

	try {
		if (value) {
			Logger.debug('starting setup')
			const setup = await totpStore.enable()
			secret.value = setup.secret
			qrUrl.value = setup.qrUrl
		} else {
			Logger.debug('starting disable')
			await totpStore.disable()
		}
	} catch (error) {
		showError(value
			? t('twofactor_totp', 'Could not enable TOTP')
			: t('twofactor_totp', 'Could not disable TOTP'))
		Logger.error('Could not change TOTP state', { error })

		// Restore on error
		enabled.value = !value
	} finally {
		loading.value = false
	}
}

/**
 * Verify the entered code to finish the setup
 */
async function enableTOTP() {
	if (loadingConfirmation.value) {
		return
	}

	loadingConfirmation.value = true
	confirmationError.value = ''

	Logger.debug('starting enable')

	try {
		await confirmPassword()
		await totpStore.confirm(confirmation.value)
		if (totpStore.totpState === state.STATE_ENABLED) {
			// Success
			qrUrl.value = ''
			secret.value = ''
			confirmation.value = ''
		} else {
			// Code is kept so Verify stays enabled and focus is not lost
			confirmationError.value = t('twofactor_totp', 'Could not verify your key. Please try again')
		}
	} catch (error) {
		showError(t('twofactor_totp', 'Could not confirm TOTP'))
		Logger.error('Could not confirm TOTP', { error })
	} finally {
		loadingConfirmation.value = false
	}
}

/**
 * Drop the unconfirmed secret when the setup dialog is closed without verifying
 */
async function cancelSetup() {
	secret.value = ''
	qrUrl.value = ''
	confirmation.value = ''
	confirmationError.value = ''
	enabled.value = false

	try {
		await confirmPassword()
		await totpStore.disable()
	} catch (error) {
		Logger.error('Could not discard TOTP setup', { error })
	}
}
</script>

<template>
	<div>
		<NcFormBox>
			<NcFormBoxSwitch
				:modelValue="enabled"
				:label="t('twofactor_totp', 'Authenticator app')"
				:description="t('twofactor_totp', 'Time-based one-time password (TOTP)')"
				@update:model-value="toggleEnabled" />
		</NcFormBox>

		<!-- Outside the form box, whose context would give the dialog buttons the row radius -->
		<NcDialog
			v-if="secret"
			:name="t('twofactor_totp', 'Set up authenticator app')"
			:noClose="loadingConfirmation"
			size="small"
			isForm
			@submit="enableTOTP"
			@update:open="cancelSetup">
			<div class="setup-dialog">
				<QR class="setup-dialog__qr" :value="qrUrl" :options="{ width: 150 }" />
				<p class="setup-dialog__text">
					{{ secretTextBefore }}<code class="setup-dialog__secret">{{ secret }}</code>{{ secretTextAfter }}
				</p>
				<NcTextField
					v-model="confirmation"
					:label="t('twofactor_totp', 'Verification code from app')"
					:error="!!confirmationError"
					:helperText="confirmationError"
					minlength="6"
					maxlength="10"
					autocomplete="one-time-code"
					inputmode="numeric"
					autocapitalize="off" />
			</div>

			<template #actions>
				<NcButton wide :disabled="loadingConfirmation" @click="cancelSetup">
					{{ t('twofactor_totp', 'Cancel') }}
				</NcButton>
				<NcButton
					type="submit"
					variant="primary"
					wide
					:disabled="!confirmation">
					<template v-if="loadingConfirmation" #icon>
						<NcLoadingIcon />
					</template>
					{{ t('twofactor_totp', 'Verify') }}
				</NcButton>
			</template>
		</NcDialog>
	</div>
</template>

<style scoped>
.setup-dialog {
	display: flex;
	flex-direction: column;
	gap: calc(2 * var(--default-grid-baseline));
}

.setup-dialog__qr {
	align-self: center;
}

.setup-dialog__text {
	overflow-wrap: anywhere;
}

.setup-dialog__secret {
	font-family: monospace;
}
</style>
