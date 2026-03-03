// Per-scenario theme tokens
const THEMES = {
  workplace: {
    color: '#4CAF50',
    dark:  '#388E3C',
    light: 'rgba(76,175,80,0.12)',
  },
  social: {
    color: '#2196F3',
    dark:  '#1565C0',
    light: 'rgba(33,150,243,0.12)',
  },
  relationship: {
    color: '#E91E63',
    dark:  '#AD1457',
    light: 'rgba(233,30,99,0.12)',
  },
}

// Each option occupies 1/3 of the pill container.
// translateX(100%) of the thumb (which is 33.33% wide) = exactly 1/3 of container.
const PILL_TRANSFORM = {
  workplace:    'translateX(0%)',
  social:       'translateX(100%)',
  relationship: 'translateX(200%)',
}

const TAB_TRANSFORM = {
  image: 'translateX(0%)',
  text:  'translateX(100%)',
}

Page({
  data: {
    inputText: '',
    inputMode: 'image',
    tabTransform: TAB_TRANSFORM.image,
    hasImage: false,
    imagePreviewUrl: '',
    scenario: 'workplace',
    loading: false,
    errMsg: '',
    themeColor: THEMES.workplace.color,
    themeDark:  THEMES.workplace.dark,
    themeLight: THEMES.workplace.light,
    pillTransform: PILL_TRANSFORM.workplace,
  },

  setInputMode(e) {
    if (this.data.loading) return
    const mode = e.currentTarget.dataset.mode
    if (mode !== 'text' && mode !== 'image') return
    this.setData({
      inputMode: mode,
      tabTransform: TAB_TRANSFORM[mode],
      errMsg: '',
    })
  },

  onUploadTap() {
    if (this.data.loading) return
    this.chooseImage()
  },

  clearImage() {
    if (this.data.loading) return
    this._imageDataURL = ''
    this.setData({ hasImage: false, imagePreviewUrl: '', errMsg: '' })
  },

  chooseImage() {
    const self = this
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed', 'original'],
      sourceType: ['album', 'camera'],
      success(res) {
        const tempPath = res.tempFilePaths && res.tempFilePaths[0]
        if (!tempPath) return
        self.setData({ imagePreviewUrl: tempPath, hasImage: true, errMsg: '' })
        const fs = wx.getFileSystemManager()
        const platform = wx.getSystemInfoSync().platform

        // 开发者工具下，临时路径是 http://tmp/...，readFile 可能失败，只用于调试
        if (platform === 'devtools') {
          fs.readFile({
            filePath: tempPath,
            encoding: 'base64',
            success(r) {
              const base64 = r.data
              const lower = (tempPath || '').toLowerCase()
              const isPng = lower.endsWith('.png')
              const dataURL = (isPng ? 'data:image/png;base64,' : 'data:image/jpeg;base64,') + base64
              self._imageDataURL = dataURL
            },
            fail(err) {
              console.error('readFile fail (devtools)', err, tempPath)
              self.setData({ errMsg: '开发者工具中读取图片失败，可在真机上测试。' })
            },
          })
          return
        }

        // 真机环境：先压缩再转 Base64，减小 cloud.callFunction 请求体
        wx.compressImage({
          src: tempPath,
          quality: 70,
          compressedWidth: 720,
          compressedHeight: 1280,
          success(cres) {
            const compressedPath = cres.tempFilePath
            fs.readFile({
              filePath: compressedPath,
              encoding: 'base64',
              success(r) {
                const base64 = r.data
                const lower = (compressedPath || '').toLowerCase()
                const isPng = lower.endsWith('.png')
                const dataURL = (isPng ? 'data:image/png;base64,' : 'data:image/jpeg;base64,') + base64
                self._imageDataURL = dataURL
              },
              fail(err) {
                console.error('readFile fail', err, compressedPath)
                self.setData({ errMsg: '图片读取失败，请重试' })
              },
            })
          },
          fail() {
            self.setData({ errMsg: '图片压缩失败，请换一张试试' })
          },
        })
      },
      fail() {},
    })
  },

  onInput(e) {
    this.setData({ inputText: e.detail.value })
  },

  setScenario(e) {
    if (this.data.loading) return
    const val = e.currentTarget.dataset.val
    const t = THEMES[val] || THEMES.workplace
    this.setData({
      scenario:      val,
      themeColor:    t.color,
      themeDark:     t.dark,
      themeLight:    t.light,
      pillTransform: PILL_TRANSFORM[val] || PILL_TRANSFORM.workplace,
    })
  },

  async submit() {
    const { inputText, inputMode, scenario, themeColor, themeDark, themeLight } = this.data

    if (inputMode === 'text') {
      if (!inputText.trim()) {
        this.setData({ errMsg: '请先输入文字内容' })
        return
      }
    } else {
      if (!this._imageDataURL) {
        this.setData({ errMsg: this.data.hasImage ? '图片处理中，请稍候再试' : '请先上传对话截图' })
        return
      }
    }

    this.setData({ loading: true, errMsg: '' })

    try {
      const payload = inputMode === 'text'
        ? { text: inputText.trim(), scenario }
        : { imageBase64: this._imageDataURL, scenario }
      const res = await wx.cloud.callFunction({
        name: 'generateAnalysis',
        data: payload,
      })

      const result = res && res.result
      if (!result || !result.ok) {
        const e = result && result.error
        const msg = typeof e === 'string' ? e : (e && e.message) || JSON.stringify(e || {})
        throw new Error(msg || '云函数返回异常')
      }

      wx.navigateTo({
        url: '/pages/report/report',
        success: function (pageRes) {
          pageRes.eventChannel.emit('analysisData', {
            analysis: result.analysis || null,
            raw_text: result.raw_text || null,
            theme: { color: themeColor, dark: themeDark, light: themeLight },
          })
        },
      })
    } catch (err) {
      let msg = err.message || String(err)
      if (msg.indexOf('IMAGE_UNAUTHORIZED') !== -1) {
        msg = '图片分析服务暂未开通，请先使用「文字输入」分析，或联系管理员开通混元视觉能力。'
      } else {
        msg = '分析失败：' + msg
      }
      this.setData({ errMsg: msg })
    } finally {
      this.setData({ loading: false })
    }
  },

  goPrivacy() {
    if (this.data.loading) return
    wx.navigateTo({ url: '/pages/privacy/privacy' })
  },
})
