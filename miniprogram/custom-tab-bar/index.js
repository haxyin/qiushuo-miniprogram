Component({
  data: {
    selected: 0,
    list: [
      {
        pagePath: 'pages/index/index',
        text: '首页',
        iconPath: 'https://api.iconify.design/lucide/home.svg?color=%2394a3b8&width=48&height=48',
        selectedIconPath: 'https://api.iconify.design/lucide/home.svg?color=%230f1729&width=48&height=48'
      },
      {
        pagePath: 'pages/user/user',
        text: '我的',
        iconPath: 'https://api.iconify.design/lucide/user.svg?color=%2394a3b8&width=48&height=48',
        selectedIconPath: 'https://api.iconify.design/lucide/user.svg?color=%230f1729&width=48&height=48'
      }
    ]
  },

  lifetimes: {
    attached() {
      this.checkActive()
    }
  },

  pageLifetimes: {
    show() {
      this.checkActive()
    }
  },

  methods: {
    checkActive() {
      const pages = getCurrentPages()
      if (pages.length > 0) {
        const route = pages[pages.length - 1].route
        const idx = this.data.list.findIndex(function(item) { return item.pagePath === route })
        if (idx !== -1) {
          this.setData({ selected: idx })
        }
      }
    },

    switchTab(e) {
      const { index, path } = e.currentTarget.dataset
      if (this.data.selected === index) return
      wx.switchTab({ url: '/' + path })
    }
  }
})
