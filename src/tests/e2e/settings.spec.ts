/**
 * SPDX-FileCopyrightText: 2025 Nextcloud GmbH and Nextcloud contributors
 * SPDX-License-Identifier: AGPL-3.0-or-later
 */

import { test, expect, type Page } from '@playwright/test'
import { login } from './login'
import { TOTP } from 'totp-generator'
import { disableTwofactorAuth, enforceTwofactorAuth } from './occ'
import { waitForNextToken } from './totp'

test.beforeAll(async () => {
	await enforceTwofactorAuth(false)
})

test.beforeEach(async ({ page }) => {
	await disableTwofactorAuth(['admin'])
	await login(page)
})

export async function enableTotp(page: Page) {
    // Go to personal settings and enable TOTP
    await page.getByRole('button', { name: 'Settings menu' }).click()
    await page.getByRole('link', { name: 'Personal settings' }).click()
    await page.getByLabel('Personal').getByRole('link', { name: 'Security' }).click()
    await page.getByRole('switch', { name: 'Authenticator app' }).click({ force: true })

    // Assert setup instructions to be shown
    await expect(page.getByRole('dialog', { name: 'Set up authenticator app' })).toContainText('Enter it manually, or scan the QR code with an authenticator app.')
    await expect(page.getByRole('dialog').locator('canvas')).toBeVisible();

    // Generate a fake TOTP and enter it
    const key = await page.getByRole('dialog').locator('code').innerText()
    const { otp, expires } = await TOTP.generate(key)
    await page.getByRole('textbox', { name: 'Verification code from app' }).fill(otp)
    await page.getByRole('button', { name: 'Verify' }).click()
    // The closing dialog would otherwise swallow the next forced click on the switch
    await expect(page.getByRole('dialog', { name: 'Set up authenticator app' })).toBeHidden()

    // Assert that TOTP was successfully enabled
    await expect(page.getByRole('switch', { name: 'Authenticator app' })).toBeChecked()

    return {
        key,
        tokenExpires: expires,
    }
}

test('enable TOTP and log in', async ({ page }) => {
    test.slow()

    const { key, tokenExpires } = await enableTotp(page)

    // Log out
    await page.getByRole('button', { name: 'Settings menu' }).click();
    await page.getByRole('link', { name: 'Log out' }).click();
    await page.waitForURL('./index.php/login*')

    // Log back in using a code
    await waitForNextToken(page, tokenExpires)
    await page.locator('#user').fill('admin')
	await page.locator('#password').fill('admin')
	await page.locator('#password').press('Enter')
    const { otp } = await TOTP.generate(key)
    await page.getByRole('textbox', { name: 'Authentication code' }).fill(otp);
    await page.getByRole('button', { name: 'Submit' }).click();

    // Assert that the user is logged in
    await expect(page).toHaveURL(/.*\/apps\/.*/)
})

test('enable TOTP and disable it again', async ({ page }) => {
    await enableTotp(page)

    // Disable TOTP
    await page.getByRole('switch', { name: 'Authenticator app' }).click({ force: true })

    // Assert that TOTP was successfully disabled
    await expect(page.getByRole('switch', { name: 'Authenticator app' })).not.toBeChecked()
})

test('show error when wrong code is entered during setup', async ({ page }) => {
    // Go to personal settings and start TOTP setup
    await page.getByRole('button', { name: 'Settings menu' }).click()
    await page.getByRole('link', { name: 'Personal settings' }).click()
    await page.getByLabel('Personal').getByRole('link', { name: 'Security' }).click()
    await page.getByRole('switch', { name: 'Authenticator app' }).click({ force: true })

    // Wait for setup form to appear
    await expect(page.getByRole('dialog', { name: 'Set up authenticator app' })).toBeVisible()

    // Enter a wrong code
    await page.getByRole('textbox', { name: 'Verification code from app' }).fill('000000')
    await page.getByRole('button', { name: 'Verify' }).click()

    // Assert that the setup form is still shown with an error (TOTP not confirmed)
    await expect(page.getByRole('dialog')).toContainText('Could not verify your key. Please try again')
    await expect(page.getByRole('dialog', { name: 'Set up authenticator app' })).toBeVisible()
})

test('submit verification code via Enter key', async ({ page }) => {
    // Go to personal settings and start TOTP setup
    await page.getByRole('button', { name: 'Settings menu' }).click()
    await page.getByRole('link', { name: 'Personal settings' }).click()
    await page.getByLabel('Personal').getByRole('link', { name: 'Security' }).click()
    await page.getByRole('switch', { name: 'Authenticator app' }).click({ force: true })

    // Wait for setup form and extract key
    await expect(page.getByRole('dialog', { name: 'Set up authenticator app' })).toBeVisible()
    const key = await page.getByRole('dialog').locator('code').innerText()
    const { otp } = await TOTP.generate(key)

    // Submit via Enter key instead of clicking Verify
    await page.getByRole('textbox', { name: 'Verification code from app' }).fill(otp)
    await page.getByRole('textbox', { name: 'Verification code from app' }).press('Enter')

    // Assert that TOTP was successfully enabled
    await expect(page.getByRole('switch', { name: 'Authenticator app' })).toBeChecked()
})

test('re-enable TOTP after disabling', async ({ page }) => {
    test.slow()
    // Enable and then disable TOTP
    await enableTotp(page)
    await page.getByRole('switch', { name: 'Authenticator app' }).click({ force: true })
    await expect(page.getByRole('switch', { name: 'Authenticator app' })).not.toBeChecked()

    // Re-enable TOTP
    await page.getByRole('switch', { name: 'Authenticator app' }).click({ force: true })
    await expect(page.getByRole('dialog', { name: 'Set up authenticator app' })).toBeVisible()
    const key = await page.getByRole('dialog').locator('code').innerText()
    const { otp } = await TOTP.generate(key)
    await page.getByRole('textbox', { name: 'Verification code from app' }).fill(otp)
    await page.getByRole('button', { name: 'Verify' }).click()

    // Assert TOTP is enabled again
    await expect(page.getByRole('switch', { name: 'Authenticator app' })).toBeChecked()
})