[English](../assets/README.md) · **简体中文**　/　[回到首页](README.md)

# 室内乐录音

`chamber.json` 收录了 [VS Chamber Orchestra Community Edition](https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e) 的部分采样，按 [CC0 1.0](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/LICENSE) 发布。Sam Gossner 和 Simon Dalzell 负责乐器录音，Elan Hickler / Soundemote 负责切分采样。立式钢琴由 Ivy Audio 的 Simon Dalzell 录制。

每个音色库都用 MIDI 根音音高索引录音。录音的采样率为 32 kHz，采用 Ogg Vorbis 格式，以 Base64 存储。选用的采样经过裁剪、高通滤波和电平平衡，尾部做了淡出。立式钢琴使用力度层 1 和 2。弓弦乐器和长笛使用轻奏长音，低音提琴使用无揉弦录音。构建离线版时，录音会嵌入播放器。

`solo.json` 来自同一份 CC0 音源的同一版本，补充了独奏小提琴揉弦弓奏（Solo Violin Arco Vib）的弱奏和强奏录音，以及独奏低音提琴拨弦（Solo Contrabass Pizz v1 rr1）录音。每条小提琴采样还保存了原始音高的偏移量，单位为音分，每 10 毫秒记录一次。播放器沿这条曲线跟随弓奏的细微变化。原录音已经包含音高起伏，因此引擎只需补上与目标颤音之间的差值。

`orchestra.json` 来自同一份 CC0 音源的同一版本，补充了管风琴（轻、响两组音栓，由 Ivy Audio 的 Simon Dalzell 录制）、两个力度的圆号、吊镲滚奏、对镲和大鼓。每段录音都从真正发声的位置开始，并调到相近的音量。

`bows.json` 来自同一份 CC0 音源的同一版本，补充了短弓：独奏小提琴的跳弓和拨弦，以及小提琴、中提琴、大提琴和低音提琴声部的跳弓。保留了轻、响两种力度和两次不同的运弓，因此快速音群不会一直重复同一段录音。每段录音都从弓咬住琴弦的位置开始，并按最初五分之一秒调整音量。

仓库里的三个音色库已经包含所需采样，无需另外下载。
