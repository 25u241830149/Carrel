'use strict'

/** A timeout is a reason to ask the user, never proof that a save succeeded. */
function installCloseGuard (win, ipcMain, dialog) {
  let sequence = 0
  let pending = null
  let timer
  let prompting = false
  let allowed = false

  function close () {
    allowed = true
    win.close()
  }

  async function failed (timeout) {
    clearTimeout(timer)
    pending = null
    prompting = true
    let response
    try {
      const result = await dialog.showMessageBox(win, {
        type: 'warning',
        message: timeout ? '尚未收到保存确认' : '未能保存到本地',
        detail: '可以重试保存，或返回编辑并备份内容。直接退出可能丢失最近的修改。',
        buttons: ['重试保存', '返回编辑', '不保存并退出'],
        defaultId: 0,
        cancelId: 1,
        noLink: true
      })
      response = result.response
    } catch (err) {
      console.error('[close] confirmation failed', err)
    } finally {
      prompting = false
    }
    if (win.isDestroyed()) return
    if (response === 0) requestSave()
    if (response === 2) close()
  }

  function requestSave () {
    pending = ++sequence
    timer = setTimeout(() => { void failed(true) }, 12000)
    try {
      win.webContents.send('app:flush', pending)
    } catch {
      void failed(false)
    }
  }

  function onFlushed (event, id, saved) {
    if (pending === null || id !== pending || event.sender !== win.webContents) return
    clearTimeout(timer)
    pending = null
    if (saved === true) close()
    else void failed(false)
  }

  ipcMain.on('app:flushed', onFlushed)
  win.on('close', (event) => {
    if (allowed) return
    event.preventDefault()
    if (pending === null && !prompting) requestSave()
  })
  win.once('closed', () => {
    clearTimeout(timer)
    ipcMain.removeListener('app:flushed', onFlushed)
  })
}

module.exports = { installCloseGuard }
