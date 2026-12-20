'use strict'

// Keep clipboard contents in Chromium. Only commands offered for the current
// user-initiated context menu can run, once, in the originating window.
function installEditMenu (win, ipcMain) {
  const contents = win.webContents
  let menuId = 0
  let allowed = []
  contents.on('context-menu', (event, { x, y, isEditable, editFlags }) => {
    event.preventDefault()
    const { canCut, canCopy, canPaste, canSelectAll } = editFlags
    allowed = []
    if (canCopy) allowed.push('copy')
    if (isEditable && canCut) allowed.push('cut')
    if (isEditable && canPaste) allowed.push('paste')
    if (isEditable && canSelectAll) allowed.push('selectAll')
    contents.send('edit:menu', { id: ++menuId, x, y, commands: allowed })
  })
  const choose = (event, id, command) => {
    if (event.sender !== contents || id !== menuId) return
    const enabled = allowed.includes(command)
    allowed = []
    if (enabled && win.isFocused()) contents[command]()
  }
  win.on('blur', () => { allowed = [] })
  contents.on('did-start-loading', () => { allowed = [] })
  ipcMain.on('edit:choose', choose)
  win.once('closed', () => ipcMain.removeListener('edit:choose', choose))
}

module.exports = { installEditMenu }
