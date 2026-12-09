Page({
  data: {
    topCards: [
      {
        id: 'career',
        name: '生涯规划',
        desc: '大学四年科学规划',
        iconUrl: 'https://api.iconify.design/lucide/compass.svg?color=%23ffffff&width=40&height=40',
        iconBg: 'linear-gradient(135deg, #667eea, #764ba2)',
        route: '/pages/career-planning/career-planning',
        tag: 'HOT',
        tagHot: true,
        delay: 0
      },
      {
        id: 'baoyan',
        name: '保研',
        desc: '推免评估 · 院校推荐',
        iconUrl: 'https://api.iconify.design/lucide/graduation-cap.svg?color=%23ffffff&width=40&height=40',
        iconBg: 'linear-gradient(135deg, #764ba2, #667eea)',
        route: '/pages/baoyan/baoyan',
        delay: 100
      }
    ],
    kaoyanChildren: [
      { subId: 'pg_plan', name: '考研规划', iconUrl: 'https://api.iconify.design/lucide/clipboard-list.svg?color=%23667eea&width=36&height=36', desc: 'AI科学备考 · 精准定位 · 一战成硕', route: '/pages/kaoyan/kaoyan', colorBar: '#667eea' },
      { subId: 'pg_assess', name: '上岸概率测评', iconUrl: 'https://api.iconify.design/lucide/trending-up.svg?color=%23667eea&width=36&height=36', desc: 'AI分析复习进度 · 评估上岸可能', route: '/pages/assess-chance/assess-chance', tag: '推荐', colorBar: '#7c3aed' },
      { subId: 'pg_exam', name: '真题解析', iconUrl: 'https://api.iconify.design/lucide/scan-search.svg?color=%23667eea&width=36&height=36', desc: 'AI透视命题规律 · 高频考点提取', route: '/pages/exam-analysis/exam-analysis', colorBar: '#6366f1' },
      { subId: 'pg_interview', name: '模拟面试', iconUrl: 'https://api.iconify.design/lucide/message-square.svg?color=%23667eea&width=36&height=36', desc: '真实院校风格 · 多维评分', route: '/pages/mock-interview/mock-interview', colorBar: '#06b6d4' },
      { subId: 'pg_transfer', name: '调剂速配', iconUrl: 'https://api.iconify.design/lucide/search.svg?color=%23667eea&width=36&height=36', desc: 'AI实时匹配全国名额', route: '/pages/transfer-match/transfer-match', tag: '高需', colorBar: '#3b82f6' }
    ],
    modules: [
      { id: 'general', name: '学业通识类', iconUrl: 'https://api.iconify.design/lucide/book-open.svg?color=%2394a3b8&width=24&height=24', pending: true },
      { id: 'quality', name: '综合素质提升类', iconUrl: 'https://api.iconify.design/lucide/star.svg?color=%2394a3b8&width=24&height=24', pending: true },
      { id: 'major_correct', name: '专业纠正项目类', iconUrl: 'https://api.iconify.design/lucide/refresh-cw.svg?color=%2394a3b8&width=24&height=24', pending: true },
      { id: 'award', name: '评奖评优类', iconUrl: 'https://api.iconify.design/lucide/award.svg?color=%2394a3b8&width=24&height=24', pending: true },
      { id: 'job', name: '就业项目类', iconUrl: 'https://api.iconify.design/lucide/briefcase.svg?color=%2394a3b8&width=24&height=24', pending: true },
      { id: 'certificate', name: '技能证书类', iconUrl: 'https://api.iconify.design/lucide/scroll.svg?color=%2394a3b8&width=24&height=24', pending: true },
      { id: 'more_stuff', name: '更多精彩', iconUrl: 'https://api.iconify.design/lucide/sparkles.svg?color=%2394a3b8&width=24&height=24', pending: true }
    ],
    loaded: false
  },

  onLoad() {
    setTimeout(() => { this.setData({ loaded: true }) }, 100)
  },

  onShow() {
    if (typeof this.getTabBar === 'function' && this.getTabBar()) {
      this.getTabBar().setData({ selected: 0 })
    }
  },

  goTopCard(e) {
    var route = e.currentTarget.dataset.route
    if (!route) { wx.showToast({ title: '即将上线，敬请期待', icon: 'none' }); return }
    wx.navigateTo({ url: route })
  },

  goKaoyanSub(e) {
    var route = e.currentTarget.dataset.route
    if (!route) { wx.showToast({ title: '即将上线，敬请期待', icon: 'none' }); return }
    wx.navigateTo({ url: route })
  },

  goModule() {
    wx.showToast({ title: '即将上线，敬请期待', icon: 'none' })
  }
})