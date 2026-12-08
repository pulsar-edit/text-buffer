const {Emitter} = require('event-kit')
const Point = require('./point')
const Range = require('./range')

// A native snapshot shared by every {TextSnapshot} created while the buffer
// was at the same version. The native snapshot is released when the last
// handle is destroyed.
class SharedTextSnapshot {
  constructor (nativeSnapshot, changeCount) {
    this.nativeSnapshot = nativeSnapshot
    this.changeCount = changeCount
    this.refCount = 0
  }

  retain () {
    this.refCount++
  }

  // Returns `true` if this was the last reference.
  release () {
    this.refCount--
    if (this.refCount > 0) return false
    this.nativeSnapshot.destroy()
    this.nativeSnapshot = null
    return true
  }
}

// Extended: A read-only view of a {TextBuffer}'s text as it was when the
// snapshot was created. Later edits to the buffer do not affect it.
//
// Creating a snapshot copies no text. But while a snapshot is alive, the
// buffer can't discard the old text it needs (after a save, that can be a
// whole extra copy of the file), and the buffer's reads get slightly slower.
// Destroy each snapshot as soon as you're done with it.
//
// A snapshot is also destroyed when its buffer is destroyed. Use
// {::onDidDestroy} to find out when that happens.
//
// Obtain one with {TextBuffer::createTextSnapshot}.
class TextSnapshot {
  constructor (buffer, shared) {
    this.buffer = buffer
    this.shared = shared
    this.shared.retain()
    this.createdAt = Date.now()
    this.destroyed = false
    this.emitter = new Emitter()
  }

  // Public: Get the text in a range, as it was when the snapshot was created.
  // Out-of-bounds ranges are clipped and reversed ranges are normalized, as
  // with {TextBuffer::getTextInRange}.
  //
  // * `range` A {Range} or range-compatible {Array}.
  //
  // Returns a {String}. Throws if the snapshot has been destroyed.
  getTextInRange (range) {
    return this.getNativeSnapshot().getTextInRange(Range.fromObject(range))
  }

  // Public: Get text by character index rather than by position, as it was
  // when the snapshot was created. Behaves like
  // {TextBuffer::getTextFromCharacterIndex}: indexes count UTF-16 code units,
  // the read starts exactly at `index` (even between a `\r` and `\n`), and a
  // read whose end would fall between a `\r` and `\n` is extended to include
  // the `\n`, so the result can be one character longer than `length`.
  //
  // * `index` A {Number} indicating the character index to start at.
  // * `length` A {Number} indicating how many characters to read.
  //
  // Returns a {String}. Throws if the snapshot has been destroyed.
  getTextFromCharacterIndex (index, length) {
    return this.getNativeSnapshot().getTextFromCharacterIndex(index, length)
  }

  // Public: Get the entire text of the snapshot.
  //
  // Returns a {String}. Throws if the snapshot has been destroyed.
  getText () {
    return this.getNativeSnapshot().getText()
  }

  // Public: Get the extent of the snapshot's text.
  //
  // Returns a {Point}. Throws if the snapshot has been destroyed.
  getExtent () {
    return Point.fromObject(this.getNativeSnapshot().getExtent())
  }

  // Public: Get the length of a line, excluding its line ending.
  //
  // * `bufferRow` A {Number} indicating the buffer row.
  //
  // Returns a {Number}, or `undefined` if `bufferRow` is past the last buffer
  // row. Throws if the snapshot has been destroyed.
  getLineLengthForRow (bufferRow) {
    return this.getNativeSnapshot().lineLengthForRow(bufferRow)
  }

  // Public: Get the number of buffer changes made since the snapshot's text
  // was captured. Useful for noticing snapshots that have lived too long.
  //
  // Returns a {Number}.
  getChangeCountSinceCreation () {
    return this.buffer.changeCount - this.shared.changeCount
  }

  // Public: Invoke the given callback when the snapshot is destroyed, either
  // by {::destroy} or because its buffer was destroyed.
  //
  // * `callback` {Function} to be called when the snapshot is destroyed.
  //
  // Returns a {Disposable} on which `.dispose()` can be called to unsubscribe.
  onDidDestroy (callback) {
    return this.emitter.on('did-destroy', callback)
  }

  // Public: Release the snapshot. Safe to call more than once.
  destroy () {
    if (this.destroyed) return
    this.destroyed = true
    this.buffer.textSnapshotDidDestroy(this)
    this.emitter.emit('did-destroy')
    this.emitter.dispose()
  }

  // Public: Returns a {Boolean} indicating whether the snapshot has been
  // destroyed.
  isDestroyed () {
    return this.destroyed
  }

  // The native snapshot may outlive this handle if other handles share it, so
  // check this handle's own state rather than relying on the native error.
  getNativeSnapshot () {
    if (this.destroyed) throw new Error('Snapshot has been destroyed')
    return this.shared.nativeSnapshot
  }
}

TextSnapshot.SharedTextSnapshot = SharedTextSnapshot

module.exports = TextSnapshot
