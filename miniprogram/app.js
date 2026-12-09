const { cloudEnvId } = require('./env.local')
App({
  onLaunch() {
    wx.cloud.init({
      env: cloudEnvId,
      traceUser: true
    })
    console.log('云开发初始化完成')
  },
  globalData: {
    userInfo: null
  }
})
