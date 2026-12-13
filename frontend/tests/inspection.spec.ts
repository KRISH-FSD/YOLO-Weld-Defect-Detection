import { expect, test, type Locator } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const sample = resolve('public/weld-sample.jpg')
const videoFixture = resolve('../.weld-runtime/test-media/weld-test.webm')

async function dragFile(target: Locator, fixture: string, name: string, eventName: 'dragenter' | 'drop' = 'drop') {
  const bytes = Array.from(await readFile(fixture))
  await target.evaluate((element, { bytes, name, eventName }) => {
    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File([new Uint8Array(bytes)], name))
    element.dispatchEvent(new DragEvent(eventName, { bubbles: true, cancelable: true, dataTransfer }))
  }, { bytes, name, eventName })
}

test('hero rotates its headline and respects reduced motion', async ({ page }, info) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Inspect welds.' })).toBeVisible()
  const first = page.getByText('Image by image.', { exact: true })
  const second = page.getByText('Frame by frame.', { exact: true })
  const animatedLine = page.locator('[data-hero-phrase]')
  await expect(animatedLine).toHaveCount(1)
  await expect(first).toBeVisible()
  await expect(first).toHaveCSS('font-family', /Beau Rivage/)
  await expect.poll(() => page.evaluate(() =>
    Array.from(document.fonts).some((face) => face.family === 'Beau Rivage' && face.status === 'loaded'),
  )).toBeTruthy()
  const pause = page.getByRole('button', { name: 'Pause hero animation' })
  if (info.project.name === 'mobile') {
    await expect(pause).toBeHidden()
    await expect(second).toBeHidden()
  } else {
    await expect(second).toBeVisible()
    await expect(second).toHaveCSS('opacity', '1')
    await expect(first).toHaveCount(0)
    await pause.click()
    await expect(page.getByRole('button', { name: 'Play hero animation' })).toBeVisible()
  }
  const artwork = page.locator('.comparison-fallback')
  await expect.poll(() => artwork.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBe(1280)
  await page.getByRole('link', { name: 'Start inspection' }).click()
  await expect(page).toHaveURL(/#inspection-input$/)
  await expect(page.getByRole('tablist', { name: 'Inspection input' })).toBeInViewport()
})

test('light hero background drifts, follows the pointer, and honors motion settings', async ({ page }, info) => {
  await page.goto('/')
  const hero = page.getByRole('region', { name: 'Inspect welds.' })
  const light = hero.locator('.hero-pointer-light')
  const field = hero.locator('.hero-light-field')
  if (info.project.name === 'mobile') {
    await expect(light).toHaveCSS('opacity', '0')
    const original = await field.evaluate((node) => getComputedStyle(node).transform)
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    await expect(field).toHaveCSS('transform', original)
    return
  }

  const initialField = await field.evaluate((node) => getComputedStyle(node).transform)
  await expect.poll(() => field.evaluate((node) => getComputedStyle(node).transform)).not.toBe(initialField)
  const xPosition = () => light.evaluate((node) => new DOMMatrixReadOnly(getComputedStyle(node).transform).m41)
  const bounds = (await hero.boundingBox())!
  await page.mouse.move(bounds.x + bounds.width * .18, bounds.y + bounds.height * .22)
  const left = await xPosition()
  await page.mouse.move(bounds.x + bounds.width * .82, bounds.y + bounds.height * .22)
  await expect.poll(xPosition).toBeGreaterThan(left + 100)

  await page.getByRole('button', { name: 'Pause hero animation' }).click()
  const stoppedAt = await xPosition()
  await page.mouse.move(bounds.x + bounds.width * .88, bounds.y + bounds.height * .22)
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  expect(await xPosition()).toBe(stoppedAt)
})

test('3D example lets users select each weld and rotate its bounding boxes', async ({ page }, info) => {
  await page.goto('/')
  const comparison = page.getByRole('figure', { name: 'Weld comparison' })
  const stage = comparison.locator('.comparison-stage')
  await expect(stage).toHaveAttribute('data-view', '3d')
  const good = comparison.getByRole('button', { name: 'Good Weld' })
  const bad = comparison.getByRole('button', { name: 'Bad Weld' })
  await expect(good).toHaveAttribute('aria-pressed', 'true')
  await bad.click()
  await expect(bad).toHaveAttribute('aria-pressed', 'true')
  await expect(good).toHaveAttribute('aria-pressed', 'false')
  await expect(comparison.getByRole('status')).toContainText('visible pits and spatter')
  const position = () => bad.evaluate((button) => button.style.getPropertyValue('--box-left'))
  const beforeArrow = await position()
  expect(beforeArrow).not.toBe('')
  await comparison.getByRole('button', { name: 'Rotate sample right' }).click()
  await expect.poll(position).not.toBe(beforeArrow)
  await expect.poll(() => stage.evaluate((element) => {
    const stage = element.getBoundingClientRect()
    return Array.from(element.querySelectorAll('button')).every((box) => {
      const { left, right, top, bottom } = box.getBoundingClientRect()
      return left >= stage.left && right <= stage.right && top >= stage.top && bottom <= stage.bottom
    })
  })).toBeTruthy()

  if (info.project.name === 'desktop') {
    const canvas = comparison.locator('canvas')
    await canvas.scrollIntoViewIfNeeded()
    const area = (await canvas.boundingBox())!
    const oldStyle = await position()
    await page.mouse.move(area.x + area.width * .4, area.y + area.height * .19)
    await page.mouse.down()
    await page.mouse.move(area.x + area.width * .52, area.y + area.height * .19, { steps: 6 })
    await page.mouse.up()
    await expect.poll(position).not.toBe(oldStyle)
  }
})

test('image upload supports keyboard-linked boxes, original view, and confidence filtering', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page).toHaveTitle('WeldScope – Weld inspection')
  await expect(page.getByRole('heading', { name: 'Inspect welds.' })).toBeVisible()
  await expect(page.getByText('Model ready')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Detected welds' })).toBeVisible()

  const responsePromise = page.waitForResponse((response) =>
    response.url().endsWith('/api/image') && response.request().method() === 'POST',
  )
  await page.locator('input[type=file]').setInputFiles(sample)
  const response = await responsePromise
  expect(response.ok()).toBeTruthy()
  expect((await response.json()).inference_ms).toBeGreaterThan(0)

  const rows = page.getByRole('list', { name: 'Detected welds' }).getByRole('button')
  await expect(rows.first()).toBeVisible()
  const firstBox = page.getByRole('button', { name: /Bounding box:/ }).first()
  await rows.first().focus()
  await page.keyboard.press('Enter')
  await expect(rows.first()).toHaveAttribute('aria-pressed', 'true')
  await expect(firstBox).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Original', exact: true }).click()
  await expect(firstBox).toHaveCount(0)
  await page.getByRole('button', { name: 'Annotated', exact: true }).click()
  await expect(firstBox).toBeVisible()
  const lastBox = page.getByRole('button', { name: /Bounding box:/ }).last()
  await lastBox.focus()
  await page.keyboard.press('Space')
  await expect(rows.last()).toHaveAttribute('aria-pressed', 'true')

  const preview = await page.getByRole('region', { name: 'Inspection preview' }).boundingBox()
  const inspector = await page.getByRole('complementary', { name: 'Detections' }).boundingBox()
  expect(preview && inspector).toBeTruthy()
  if (info.project.name === 'mobile') {
    expect(inspector!.y).toBeGreaterThan(preview!.y + preview!.height - 1)
  } else {
    expect(inspector!.x).toBeGreaterThan(preview!.x + preview!.width - 1)
  }
  expect(await page.evaluate(() => {
    const stage = document.querySelector('.inspection-stage')!.getBoundingClientRect()
    const card = document.querySelector('.preview-card')!.getBoundingClientRect()
    return stage.right <= card.right && document.documentElement.scrollWidth <= document.documentElement.clientWidth
  })).toBeTruthy()
  expect(errors).toEqual([])

  if (process.env.WELD_QA_SCREENSHOTS) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await page.screenshot({ path: resolve(process.env.WELD_QA_SCREENSHOTS, 'weldscope-' + info.project.name + '.png'), fullPage: true })
  }
  const threshold = page.getByRole('slider', { name: 'Confidence threshold' })
  await threshold.focus()
  await page.keyboard.press('End')
  await expect(page.getByText('No detections at this threshold')).toBeVisible()
  await expect(firstBox).toHaveCount(0)
})

test('image drop uploads real bytes and malformed images show an error', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('list', { name: 'Detected welds' })).toBeVisible()
  const uploaded = page.waitForResponse((response) =>
    response.url().endsWith('/api/image') && response.request().method() === 'POST',
  )
  await dragFile(page.locator('.inspection-stage'), sample, 'drop.jpg')
  expect((await uploaded).ok()).toBeTruthy()
  await expect(page.getByText('drop.jpg')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({
    name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('invalid image'),
  })
  await expect(page.getByRole('alert')).toContainText('could not be decoded')
})

test('system drops on the hero and results switch between video and image', async ({ page }) => {
  await page.goto('/')
  const hero = page.getByRole('region', { name: 'Inspect welds.' })
  await dragFile(hero, videoFixture, 'recording.WEBM', 'dragenter')
  await expect(hero.getByText('Release to inspect the file.')).toBeVisible()
  const videoResponse = page.waitForResponse((response) => response.url().endsWith('/api/video'))
  await dragFile(hero, videoFixture, 'recording.WEBM')
  expect((await videoResponse).ok()).toBeTruthy()
  await expect(page.getByRole('tab', { name: 'Video' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('Video processed')).toBeVisible()
  await expect(page.getByText('recording.WEBM')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Play video' })).toBeEnabled()

  const results = page.getByRole('complementary', { name: 'Detections' })
  await dragFile(results, sample, 'unsupported.txt')
  await expect(page.getByRole('alert')).toContainText('Choose a JPEG, PNG, or WebP image')
  await expect(page.getByRole('tab', { name: 'Video' })).toHaveAttribute('aria-selected', 'true')

  await dragFile(results, sample, 'system-photo.JPG')
  await expect(page.getByRole('tab', { name: 'Image' })).toHaveAttribute('aria-selected', 'true')
  await expect(page.getByText('system-photo.JPG')).toBeVisible()
  await expect(results.getByRole('list', { name: 'Detected welds' })).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(hero.getByText('Drop an image or video anywhere.')).toBeVisible()
})

test('video streams processing progress and shows detections during playback and seeking', async ({ page }) => {
  await page.goto('/')
  const imageTab = page.getByRole('tab', { name: 'Image' })
  await imageTab.focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Video' })).toBeFocused()
  const response = page.waitForResponse((res) => res.url().endsWith('/api/video'))
  await page.locator('input[type=file]').setInputFiles(videoFixture)
  await expect(page.getByRole('progressbar', { name: 'Video processing progress' })).toBeVisible()
  expect((await response).ok()).toBeTruthy()
  await expect(page.getByText('Video processed')).toBeVisible()
  await expect(page.getByText('24 frames')).toBeVisible()
  await expect(page.getByRole('list', { name: 'Detected welds' })).toBeVisible()
  await page.getByRole('button', { name: 'Play video' }).click()
  const currentTime = () => page.locator('video').evaluate((video) => (video as HTMLVideoElement).currentTime)
  await expect.poll(currentTime).toBeGreaterThan(0.15)
  const position = page.getByRole('slider', { name: 'Video position' })
  await position.fill('1.2')
  await expect.poll(currentTime).toBeGreaterThan(1)
  await expect(page.getByRole('button', { name: /Bounding box:/ }).first()).toBeVisible()
})

test('webcam sends browser frames to the model and stops camera tracks', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('tab', { name: 'Webcam' }).click()
  const response = page.waitForResponse((res) => res.url().endsWith('/api/webcam'))
  await page.getByRole('button', { name: 'Start camera' }).click()
  const inference = await response
  expect(inference.ok()).toBeTruthy()
  expect((await inference.json()).detections.length).toBeGreaterThan(0)
  await expect(page.getByText('Live camera', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: /Bounding box:/ }).first()).toBeVisible()
  const track = await page.locator('video').evaluateHandle((element) =>
    ((element as HTMLVideoElement).srcObject as MediaStream).getVideoTracks()[0],
  )
  await page.getByRole('button', { name: 'Stop camera' }).click()
  await expect(page.getByText('Camera is off')).toBeVisible()
  expect(await page.locator('video').evaluate((element) => (element as HTMLVideoElement).srcObject)).toBeNull()
  expect(await track.evaluate((cameraTrack) => cameraTrack.readyState)).toBe('ended')
  await track.dispose()
})

test('denied webcam permission leaves Start available and explains the error', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException('Permission denied', 'NotAllowedError')
    }
  })
  await page.goto('/')
  await page.getByRole('tab', { name: 'Webcam' }).click()
  await page.getByRole('button', { name: 'Start camera' }).click()
  await expect(page.getByRole('alert')).toContainText('Camera access was denied')
  await expect(page.getByRole('button', { name: 'Start camera' })).toBeEnabled()
})
