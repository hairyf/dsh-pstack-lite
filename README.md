<h1 align='center'><samp>dsh-pstack-lite</samp></h1>

<p align='center'>
  <samp>把 pstack 的全部用户技能变成 DSH <code>/</code> 指令组。</samp>
  <br>
  <br>
  <a href='https://www.npmjs.com/package/dsh-pstack-lite'>
    <img src='https://img.shields.io/npm/v/dsh-pstack-lite?color=333&labelColor=555&style=flat-square' alt='version'>
  </a>
</p>

<p align='center'><img src='./docs/command-groups.png' width='520' alt='指令组'></p>

## Compatibility

Requires DSH `>=0.4.0-rc.1 <0.5.0` (DSH 0.4.x with Cordis 4.3). DSH 0.3.x is no longer supported.

## Config

技能按功能组开关。四个角色（General、Poteto Agent、Comment Sicko、Readonly）默认跟随统一模型，可分别替换。「允许模型访问所有可用提供商」默认关闭；使用过 pstack 命令的会话才启用子代理工具。

## Usage

```sh
dsh plugin --profile web add dsh-pstack-lite
```

## License

[MIT](./LICENSE.md)

Thanks to [pstack](https://github.com/backnotprop/pstack).
