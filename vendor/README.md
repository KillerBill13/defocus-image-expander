# pako

`pako.js` 封装了 [pako 1.0.11](https://github.com/nodeca/pako/tree/1.0.11) 的压缩与底层 zlib 解压模块，供 ES 模块导入。打包用的闭包属于本项目，内部模块保持上游源码和许可声明。MIT 与 Zlib 许可见文件头及对应模块。该文件随仓库提交，因此默认构建可以完全离线运行。

模块取自上游的 `lib/deflate.js`、`lib/utils/{common,strings}.js` 和 `lib/zlib` 下的 deflate、inflate、inffast、inftrees、trees、adler32、crc32、messages、zstream。替换依赖后应完整运行 PNG、坏流、内嵌 Worker 与独立解码测试。
