# GoSome 生产环境部署

向 `deploy` 分支推送提交后，GitHub Actions 会将任务分配给生产服务器上的
self-hosted Runner。Runner 在服务器本机检出触发流水线的提交，使用
`server-ce/Dockerfile` 构建以提交 SHA 标记的镜像，然后通过 Docker Compose
启动应用并执行健康检查。

该方案不使用 GHCR，不发布生产镜像，也不需要在 GitHub 与生产服务器之间配置
部署用 SSH。服务器上的 Runner 负责接收任务，因此仍然需要能够访问 GitHub；
源码检出使用流水线自动生成的临时凭据，不需要配置长期有效的 GitHub PAT。

## 1. 准备生产服务器

服务器应为 Linux（x64 或 ARM64），并安装以下软件：

- Docker Engine、Docker Compose 插件和 Docker Buildx 插件
- Git、`curl`、`openssl` 和 `tar`
- 能够通过 HTTPS 访问 GitHub、Docker Hub 和 npm
- 足够的构建资源；建议至少 8 GB 内存和 50 GB 可用磁盘空间

部署目录（本机当前使用 `/opt/gosome`，Runner 用户需可写）：

```shell
sudo install -d -m 0755 -o "$USER" -g "$USER" \
  /opt/gosome /opt/gosome/deploy /opt/gosome/releases
```

部署脚本使用 `sudo docker`。Runner 用户需要对 `docker` 免密 sudo，或已加入
`docker` 组。Docker 权限等同于主机 root，Runner 只能用于受信任的生产部署。

## 2. 将生产服务器注册为 Runner

在 GitHub 仓库中打开：

```text
Settings → Actions → Runners → New self-hosted runner
```

按本机架构选择 Linux 与 **x64 或 ARM64**，下载并解压到例如
`~/actions-runner`，使用页面临时令牌注册。

默认标签（ARM64 示例）：

```text
self-hosted, Linux, ARM64
```

工作流 `runs-on` 已匹配上述默认标签。安装为 systemd 服务并确认状态为
`Online`：

```shell
sudo ./svc.sh install
sudo ./svc.sh start
sudo ./svc.sh status
```

Runner 会执行仓库中的工作流代码，并拥有 Docker 权限。只能将它注册到 GoSome
私有仓库；必须保护 `deploy` 分支，禁止未经审查的工作流变更进入该分支。不要在
这台 Runner 上运行来自 Fork 或其他不受信任来源的工作流。

## 3. 配置生产环境参数

首次部署前，将环境变量模板复制到服务器：

```shell
scp deploy/deploy.env.example \
  gosome-deploy@SERVER:/opt/gosome/deploy/deploy.env
scp deploy/production.env.example \
  gosome-deploy@SERVER:/opt/gosome/deploy/production.env
```

登录服务器并编辑这两个文件。为占位密钥生成随机值：

```shell
openssl rand -hex 32
```

注意：

- `STAGING_PASSWORD` 与 `V1_HISTORY_PASSWORD` **必须相同**，否则创建项目会 500。
- `OVERLEAF_SITE_URL` / `ALLOWED_ORIGINS` / `PUBLIC_URL` 必须与浏览器访问地址一致。
- 纯 HTTP 部署时**不要设置** `OVERLEAF_SECURE_COOKIE`（CE 中只要该变量存在就会启用 Secure Cookie，导致注册/登录 CSRF 失败）。仅在 HTTPS 时设置 `OVERLEAF_SECURE_COOKIE=true`。

`deploy.env` 默认使用本地镜像仓库名 `gosome`。`production.env` 包含生产密钥，
禁止提交到 Git。应用默认监听 `127.0.0.1:8080`，应通过宿主机上的 HTTPS 反向
代理对外提供服务，并将 `OVERLEAF_SITE_URL` 设置为最终的公网 HTTPS 地址。

该方案不需要执行 Docker registry 登录。

## 4. 配置 GitHub

创建名为 `production` 的 GitHub Environment，并将允许部署的分支限制为
`deploy`。流水线不需要部署 SSH 密钥或 GHCR 凭据。

可以添加以下 Environment variable：

- `DEPLOY_PATH`：服务器上的部署根目录，默认值为 `/opt/gosome`

保护 `deploy` 分支，只允许通过审查后的合并更新它。工作流匹配带有
`self-hosted`、`linux` 和 `ARM64`（或对应架构）标签的 self-hosted Runner。
若机器上有多台 Runner，请为生产机增加专用标签并同步修改
`.github/workflows/deploy.yml` 中的 `runs-on`。

## 5. 首次发布

部署文件提交到 `main` 后，可以在不切换本地分支的情况下创建远程
`deploy` 分支：

```shell
git push origin main:deploy
```

后续发布应创建从 `main` 到 `deploy` 的 Pull Request，审查并合并。Runner
收到任务后会在服务器本机构建、部署，并自动检查 HTTP 端点。

## 6. 浏览器手工验证

流水线成功后，在浏览器中依次验证：

1. 打开 `OVERLEAF_SITE_URL` 配置的地址并登录。
2. 创建项目并编辑文档。
3. 编译一个简单的 LaTeX 文档并打开生成的 PDF。
4. 刷新页面，确认项目和文档修改已经持久化。
5. 打开 Agent 界面并发送请求，确认生产环境 AI API 配置可用。

需要排查服务状态时，在生产服务器执行：

```shell
cd /opt/gosome/deploy
sudo docker compose --env-file .release.env ps
sudo docker compose --env-file .release.env logs --tail=200 sharelatex
```

## 7. 回滚

每次成功构建都会在服务器保留以提交 SHA 标记的本地镜像。部署脚本会记录上一个
成功版本，可以执行以下命令回滚：

```shell
/opt/gosome/deploy/rollback.sh
```

也可以切换到服务器上仍然存在的指定版本镜像：

```shell
/opt/gosome/deploy/deploy.sh OLD_40_CHARACTER_COMMIT_SHA
```

清理 Docker 数据时，不要删除当前版本和上一版本的镜像。如果旧镜像已删除，但
该提交的发布源码仍保存在服务器，可以重新构建并部署：

```shell
/opt/gosome/deploy/build.sh OLD_40_CHARACTER_COMMIT_SHA
/opt/gosome/deploy/deploy.sh OLD_40_CHARACTER_COMMIT_SHA
```

MongoDB、Redis 和应用数据使用具名卷，切换应用镜像不会替换这些数据。执行数据库
结构迁移或其他会修改数据的发布前，必须独立备份相关数据卷。
