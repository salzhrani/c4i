import { createAgent } from '@ui-sdk/react/agent'

const agent = createAgent({
  allow: (step) => !step.confirm || window.confirm(step.confirm),
})

Object.assign(window, { agent })

export { agent }
