import { expect, test, type Page } from '@playwright/test'

import { disableCompletionStats, mockBackend, sentenceOnScreen } from './fixtures'

const field = (page: Page) => page.locator('input[lang="th"]')
const settingsButton = (page: Page) => page.getByRole('button', { name: 'Settings' })
const option = (page: Page, label: string) => page.getByRole('radio', { name: label })

/** Opens the settings menu and picks one of its Auto/On/Off options. */
async function chooseVirtualKeyboard(page: Page, label: string) {
  await settingsButton(page).click()
  await option(page, label).click()
}

test.describe('phone-sized, touch-primary viewport', () => {
  // Small screen + no hover-capable pointer is exactly the phone
  // classification from lib/device.ts.
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('the OS virtual keyboard is suppressed by default', async ({ page }) => {
    await mockBackend(page)
    await page.goto('/')
    await sentenceOnScreen(page)

    await expect(field(page)).toHaveAttribute('inputmode', 'none')
  })

  test('the settings menu forces it back on, without a reload', async ({ page }) => {
    await mockBackend(page)
    await page.goto('/')
    await sentenceOnScreen(page)
    await expect(field(page)).toHaveAttribute('inputmode', 'none')

    await chooseVirtualKeyboard(page, 'On')

    await expect(field(page)).toHaveAttribute('inputmode', 'text')
  })

  test('choosing Auto again follows the device once more', async ({ page }) => {
    await mockBackend(page)
    await page.goto('/')
    await sentenceOnScreen(page)

    await chooseVirtualKeyboard(page, 'On')
    await expect(field(page)).toHaveAttribute('inputmode', 'text')

    await chooseVirtualKeyboard(page, 'Auto')
    await expect(field(page)).toHaveAttribute('inputmode', 'none')
  })

  test('the menu closes after a choice, and on Escape', async ({ page }) => {
    await mockBackend(page)
    await page.goto('/')
    await sentenceOnScreen(page)

    await chooseVirtualKeyboard(page, 'On')
    await expect(option(page, 'On')).toBeHidden()

    await settingsButton(page).click()
    await expect(option(page, 'Off')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(option(page, 'Off')).toBeHidden()
  })
})

test.describe('a non-touch viewport', () => {
  test('the OS virtual keyboard is left available by default', async ({ page }) => {
    await mockBackend(page)
    await page.goto('/')
    await sentenceOnScreen(page)

    await expect(field(page)).toHaveAttribute('inputmode', 'text')
  })

  test('the settings menu can still force it off', async ({ page }) => {
    await mockBackend(page)
    await page.goto('/')
    await sentenceOnScreen(page)

    await chooseVirtualKeyboard(page, 'Off')

    await expect(field(page)).toHaveAttribute('inputmode', 'none')
  })
})

test.describe('the on-screen keyboard, separately from the OS one', () => {
  test('Hide removes the board; a physical keyboard still works', async ({ page }) => {
    await mockBackend(page)
    await page.goto('/')
    // Only the final '✓ Correct' confirmation below cares about this setting.
    await disableCompletionStats(page)
    const sentence = await sentenceOnScreen(page)
    await expect(page.getByRole('button', { name: 'Backspace' })).toBeVisible()

    await settingsButton(page).click()
    await option(page, 'Hide').click()

    await expect(page.getByRole('button', { name: 'Backspace' })).toBeHidden()

    // The board is gone, but the field is a plain input — typing and
    // checking work exactly as they do with the board on screen.
    await field(page).fill(sentence)
    await field(page).press('Enter')
    await expect(page.getByText('✓ Correct')).toBeVisible()
  })

  test('Show brings it back', async ({ page }) => {
    await mockBackend(page)
    await page.goto('/')
    await sentenceOnScreen(page)

    await settingsButton(page).click()
    await option(page, 'Hide').click()
    await expect(page.getByRole('button', { name: 'Backspace' })).toBeHidden()

    await settingsButton(page).click()
    await option(page, 'Show').click()
    await expect(page.getByRole('button', { name: 'Backspace' })).toBeVisible()
  })
})

test.describe('the settings menu on a short screen', () => {
  // Shorter than the open menu itself, so the menu cannot fit below its button.
  test.use({ viewport: { width: 1280, height: 420 } })

  test('scrolls inside itself instead of making the page taller', async ({ page }) => {
    await mockBackend(page)
    await page.goto('/')
    await sentenceOnScreen(page)

    const pageHeight = () => page.evaluate(() => document.documentElement.scrollHeight)
    const before = await pageHeight()

    await settingsButton(page).click()
    const menu = page.locator('[aria-haspopup="true"] + div')
    await expect(menu).toBeVisible()

    expect(await pageHeight()).toBe(before)
    expect(await menu.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true)

    // The last control is still reachable by scrolling the menu.
    await page.locator('#interface-language').selectOption('de')
    await expect(page.locator('#interface-language')).toHaveValue('de')
  })
})
