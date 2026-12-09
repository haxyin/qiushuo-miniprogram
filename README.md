# 求硕 · 大学生升学陪跑小程序

求硕是一款面向大学生的微信小程序，提供生涯规划、考研与保研规划、备考测评、真题解析、复试模拟和调剂建议。小程序通过微信云开发调用 DeepSeek，生成结构化报告，并提供报告历史、成长档案及积分充值入口。

## 项目结构

| 目录 | 用途 |
| --- | --- |
| `miniprogram/` | 小程序页面、交互和静态资源 |
| `cloudfunctions/aiplan/` | AI 规划、评估、面试出题与评分、报告记录 |
| `cloudfunctions/user/` | 登录、用户资料、邀请码和积分 |
| `cloudfunctions/archive/` | 用户档案查询和管理员录入 |
| `cloudfunctions/payment/` | 充值订单和支付回调 |
| `db-migrate/` | 云开发数据库迁移脚本 |

## 本地配置

1. 在微信开发者工具中导入仓库目录，使用自己的小程序 AppID。仓库中的 `project.config.json` 使用占位 AppID。
2. 将 `miniprogram/env.example.js` 复制为 `miniprogram/env.local.js`，填写自己的云开发环境 ID。本地配置文件由 Git 忽略。
3. 将业务云函数部署到自己的云开发环境，并准备各函数所用的数据库集合和权限。在 `aiplan` 云函数的环境变量里配置 `DEEPSEEK_API_KEY`。使用微信支付时，在 `payment` 云函数配置 `SUB_MCH_ID` 和对应的支付能力。
4. 提交代码前保留仓库里的占位 AppID。真实 AppID、支付商户号和各类凭据请留在自己的开发或云端环境。

考研测评、真题解析和调剂建议由模型根据表单输入生成。院校政策、分数线和调剂名额以官方发布为准。

## 数据库迁移

迁移脚本会从源环境读取数据并写入目标环境。执行前先核对环境和脚本里的集合列表。分别设置以下环境变量，在 `db-migrate` 中执行 `npm install` 和 `npm run migrate`。

| 用途 | 环境变量 |
| --- | --- |
| 源环境 | `CLOUDBASE_SOURCE_ENV`、`CLOUDBASE_SOURCE_SECRET_ID`、`CLOUDBASE_SOURCE_SECRET_KEY` |
| 目标环境 | `CLOUDBASE_TARGET_ENV`、`CLOUDBASE_TARGET_SECRET_ID`、`CLOUDBASE_TARGET_SECRET_KEY` |
