# 求硕 · 大学生升学陪跑小程序

我开发了一个面向大学生的微信小程序，把择校与备考规划、复试练习和报告回看放在同一套流程里。学生填写专业背景、升学目标和备考进度，小程序按任务生成分阶段计划、院校建议或练习反馈。

**技术栈** · 微信原生小程序（WXML、WXSS、JavaScript） · 微信云开发（Node.js 云函数、云数据库） · DeepSeek Chat API · 微信支付

## 我做了什么

- **设计并实现升学与备考流程。** 按考研、保研、生涯规划等场景设计表单和结果页。学生可以在小程序内填写目标、查看结构化报告，并在个人中心回看已保存的报告。
- **开发 AI 云函数和模拟面试。** 为不同任务设计提示词，考研规划等场景约定 JSON 输出字段，在云端完成模型调用、解析和报告保存。模拟面试先生成一组题目，由小程序逐题收集回答，再提交完整问答进行综合评分。
- **实现产品配套功能。** 使用微信身份关联用户资料、历史报告和成长档案，加入邀请码、积分余额、充值订单和支付回调。成长档案由管理员录入，学生查看自己的档案。

## 核心功能

| 场景 | 用户可以做什么 |
| --- | --- |
| 考研与保研规划 | 按目标专业、学习背景和当前进度生成择校建议、备考阶段计划或推免规划 |
| 生涯规划 | 按预估分、兴趣和城市偏好查看院校和专业建议 |
| 备考辅助 | 获取复习短板分析、真题备考建议和调剂方向建议 |
| 复试模拟 | 逐题练习专业题、英语题和综合素质题，获得内容、逻辑、表达与应变维度的反馈 |
| 个人中心与成长档案 | 查阅历史报告、管理资料和邀请码、查看充值订单及成长档案 |

上岸测评、真题解析和调剂建议由模型根据表单信息生成。录取数据、院校政策和实时调剂名额请以官方发布为准。

## 界面预览

| 首页 | 考研规划报告 |
| :---: | :---: |
| <img src="docs/screenshots/home.png" alt="求硕首页，展示生涯规划、保研与考研工具入口" width="265"> | <img src="docs/screenshots/plan-report.png" alt="考研规划报告示例，展示个人情况分析和院校建议" width="265"> |

截图来自微信开发者工具模拟器，报告使用虚构示例数据。

## 技术实现

**考研规划的生成流程**

```mermaid
flowchart LR
    A["微信小程序 · 场景表单"] --> B["aiplan 云函数 · 任务分流与积分校验"]
    B --> C["DeepSeek · 按任务生成 JSON"]
    C --> D["云函数 · 解析结果"]
    D --> E["云数据库 · 保存报告"]
    D --> F["小程序 · 渲染报告"]
    E --> G["个人中心 · 回看历史"]
```

| 实现 | 源码 |
| --- | --- |
| **任务编排与结构化输出**。前端根据操作传入 `action`，云函数选用对应提示词，并按任务字段组织报告。考研规划将模型返回的 JSON 解析为院校建议、复习计划和资料清单。考研规划会校验关键报告内容，并在模型调用、解析或保存失败时尝试返还积分。 | [考研规划](cloudfunctions/aiplan/index.js#L122) · [报告解析](cloudfunctions/aiplan/index.js#L361) |
| **两阶段模拟面试**。模型先根据目标院校、专业和报考类型生成题目。页面记录题号和答题内容，答完后再发起一次评分请求。 | [面试页面](miniprogram/pages/mock-interview/mock-interview.js) · [出题和评分](cloudfunctions/aiplan/index.js#L943) |
| **云端身份与访问控制**。云函数获取微信 OpenID，按用户查询报告和档案。档案录入前检查操作者是否为管理员。 | [用户云函数](cloudfunctions/user/index.js) · [档案云函数](cloudfunctions/archive/index.js) |
| **积分和支付**。生成报告时用数据库条件更新，仅在余额足够时扣减积分；充值由支付云函数创建订单，收到成功回调后更新订单和积分。 | [积分扣减](cloudfunctions/aiplan/index.js#L26) · [支付云函数](cloudfunctions/payment/index.js) |

## 本地运行

1. 将 [`miniprogram/env.example.js`](miniprogram/env.example.js) 复制为 `miniprogram/env.local.js`，填入自己的云开发环境 ID。Git 会忽略这个本地文件。
2. 用微信开发者工具导入项目，选择自己的小程序 AppID。仓库内的 [`project.config.json`](project.config.json) 使用占位 AppID，提交代码时请保留占位值。
3. 部署 `aiplan`、`user`、`archive` 和 `payment` 云函数，并准备对应的数据库集合和权限。将 `DEEPSEEK_API_KEY` 配置在 `aiplan` 云函数环境变量中。启用充值时，在 `payment` 云函数配置 `SUB_MCH_ID` 并开通相应的微信支付能力。

<details>
<summary>数据库迁移</summary>

[迁移脚本](db-migrate/migrate.js) 会从源环境读取集合并写入目标环境。核对源环境、目标环境和脚本中的集合列表后，设置以下环境变量，再在 `db-migrate` 中运行 `npm install` 和 `npm run migrate`。

| 用途 | 环境变量 |
| --- | --- |
| 源环境 | `CLOUDBASE_SOURCE_ENV`、`CLOUDBASE_SOURCE_SECRET_ID`、`CLOUDBASE_SOURCE_SECRET_KEY` |
| 目标环境 | `CLOUDBASE_TARGET_ENV`、`CLOUDBASE_TARGET_SECRET_ID`、`CLOUDBASE_TARGET_SECRET_KEY` |

</details>
