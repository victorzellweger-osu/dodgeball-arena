import type { InputState } from './types'

export class InputManager {
  state: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    jump: false,
    duck: false,
    dodgeLeft: false,
    dodgeRight: false,
    mouseDown: false,
    mouseDownTime: 0,
    mouseDeltaX: 0,
    mouseDeltaY: 0,
  }

  private keyStates: Record<string, boolean> = {}
  private container: HTMLElement
  private onThrowCallback: ((power: number) => void) | null = null
  private boundKeyDown: (e: KeyboardEvent) => void
  private boundKeyUp: (e: KeyboardEvent) => void
  private boundMouseDown: (e: MouseEvent) => void
  private boundMouseUp: (e: MouseEvent) => void
  private boundMouseMove: (e: MouseEvent) => void
  private boundPointerLockChange: () => void

  isPointerLocked = false

  constructor(container: HTMLElement) {
    this.container = container

    this.boundKeyDown = this.onKeyDown.bind(this)
    this.boundKeyUp = this.onKeyUp.bind(this)
    this.boundMouseDown = this.onMouseDown.bind(this)
    this.boundMouseUp = this.onMouseUp.bind(this)
    this.boundMouseMove = this.onMouseMove.bind(this)
    this.boundPointerLockChange = this.onPointerLockChange.bind(this)

    document.addEventListener('keydown', this.boundKeyDown)
    document.addEventListener('keyup', this.boundKeyUp)
    container.addEventListener('mousedown', this.boundMouseDown)
    document.addEventListener('mouseup', this.boundMouseUp)
    document.addEventListener('mousemove', this.boundMouseMove)
    document.addEventListener('pointerlockchange', this.boundPointerLockChange)
  }

  onThrow(callback: (power: number) => void) {
    this.onThrowCallback = callback
  }

  private onKeyDown(e: KeyboardEvent) {
    this.keyStates[e.code] = true
    this.updateState()
  }

  private onKeyUp(e: KeyboardEvent) {
    this.keyStates[e.code] = false
    this.updateState()
  }

  private onMouseDown(_e: MouseEvent) {
    if (!this.isPointerLocked) {
      this.container.requestPointerLock()
      return
    }
    this.state.mouseDown = true
    this.state.mouseDownTime = performance.now()
  }

  private onMouseUp(_e: MouseEvent) {
    if (this.isPointerLocked && this.state.mouseDown) {
      const holdTime = performance.now() - this.state.mouseDownTime
      const power = Math.min(1, holdTime / 1000) // Max power at 1 second hold
      this.onThrowCallback?.(power)
    }
    this.state.mouseDown = false
  }

  private onMouseMove(e: MouseEvent) {
    if (!this.isPointerLocked) return
    this.state.mouseDeltaX += e.movementX
    this.state.mouseDeltaY += e.movementY
  }

  private onPointerLockChange() {
    this.isPointerLocked = document.pointerLockElement === this.container
  }

  consumeMouseDelta(): { dx: number; dy: number } {
    const dx = this.state.mouseDeltaX
    const dy = this.state.mouseDeltaY
    this.state.mouseDeltaX = 0
    this.state.mouseDeltaY = 0
    return { dx, dy }
  }

  private updateState() {
    this.state.forward = !!(this.keyStates['KeyW'] || this.keyStates['ArrowUp'])
    this.state.backward = !!(this.keyStates['KeyS'] || this.keyStates['ArrowDown'])
    this.state.left = !!(this.keyStates['KeyA'] || this.keyStates['ArrowLeft'])
    this.state.right = !!(this.keyStates['KeyD'] || this.keyStates['ArrowRight'])
    this.state.jump = !!(this.keyStates['Space'])
    this.state.duck = !!(this.keyStates['KeyC'] || this.keyStates['ControlLeft'] || this.keyStates['ControlRight'])
    this.state.dodgeLeft = !!(this.keyStates['KeyQ'])
    this.state.dodgeRight = !!(this.keyStates['KeyE'])
  }

  dispose() {
    document.removeEventListener('keydown', this.boundKeyDown)
    document.removeEventListener('keyup', this.boundKeyUp)
    this.container.removeEventListener('mousedown', this.boundMouseDown)
    document.removeEventListener('mouseup', this.boundMouseUp)
    document.removeEventListener('mousemove', this.boundMouseMove)
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange)
  }
}
