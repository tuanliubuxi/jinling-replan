export type PlaceVideo = { id: string; title: string; author: string; views: number; part?: number };

// 站内标题为编辑导览。播放量来自稿件公开统计，多分集作品显示合集量。
export const videoCheckedAt = "2026-12-22";
export const placeVideos: Record<string, PlaceVideo[]> = {
  "mingxiaoling": [
    {"id":"BV11S4y1u7bj","title":"沿神道步行看明孝陵","author":"楚狂-漫游中国","views":22781},
    {"id":"BV1c142187qe","title":"入口怎么选，陵区怎么看","author":"跟着小雨去旅行","views":11043},
  ],
  "citywall": [
    {"id":"BV1AT4y1D72D","title":"从鸡鸣寺走上明城墙","author":"楚狂-漫游中国","views":69633},
    {"id":"BV1x51XYVEzA","title":"明城墙与玄武湖怎样串联","author":"漫游南京","views":6166},
  ],
  "zhongshanling": [
    {"id":"BV11qCQBcE1K","title":"走进中山陵","author":"跟着阿木去旅行","views":3059},
    {"id":"BV1Xbx9zpEjB","title":"博爱坊至祭堂的建筑线索","author":"冒险家安迪","views":467},
  ],
  "wutong": [
    {"id":"BV16r421K714","title":"南京夏日游记里的梧桐大道","author":"Saury不爱吃鱼","views":94218},
    {"id":"BV1s34y1m7zN","title":"清晨雨中的陵园路","author":"人文之景点","views":7396},
    {"id":"BV1Dx4y1E7xN","title":"沿梧桐大道步行听城市环境声","author":"蛙哥走中国","views":1373},
  ],
  "xuanwuhu": [
    {"id":"BV11T4y1S79b","title":"玄武湖公园全程漫步","author":"楚狂-漫游中国","views":102344},
    {"id":"BV1aA411L7mc","title":"空中看玄武湖与紫金山","author":"SceneryChaser","views":40252},
  ],
  "fuzimiao": [
    {"id":"BV1bs4y1x7VE","title":"夫子庙小吃街探访与消费体验","author":"猴儿甜猴儿甜","views":602193},
    {"id":"BV1BU4y1t7rh","title":"从湖畔到夫子庙的一日游记","author":"_VVVivi_","views":21886},
  ],
  "qinhuai_night": [
    {"id":"BV1pb4y1d7Ge","title":"夜游夫子庙与秦淮河","author":"一個朵拉","views":16343},
    {"id":"BV1jEBCBCEtv","title":"从东水关到夫子庙的水岸夜景","author":"城市漫游者-CityWalker","views":3989},
    {"id":"BV156421w7cm","title":"秦淮河夜航全程记录","author":"喵可夫斯基Miao","views":2082},
  ],
  "laomendong": [
    {"id":"BV1AD4y1r7ec","title":"老门东十一种小吃实测","author":"猴儿甜猴儿甜","views":493587},
  ],
  "bridge": [
    {"id":"BV1dt411v74s","title":"1969 年影像里的大桥工程","author":"羊加零等于几","views":44948},
  ],
  "xinjiekou": [
    {"id":"BV1ht421P72T","title":"德基广场内部探访","author":"打卡南京","views":55139},
    {"id":"BV1844y1t7yj","title":"俯瞰新街口十字路口","author":"自然博物者","views":48934},
  ],
  "kexiang": [
    {"id":"BV1C64y1j7bv","title":"沿科巷逛吃三小时","author":"西边有座桥","views":191917},
    {"id":"BV1ZL411f7jr","title":"从科巷早点开始的南京八店探访","author":"不喝可乐的王可可","views":53034},
    {"id":"BV1XM4y1Y74Z","title":"本地人带路逛科巷小店","author":"韩小闹_","views":24545},
  ],
  "xinanli": [
    {"id":"BV1p7411y72L","title":"甘熙故居的院落与家族故事","author":"大高小高爱生活","views":4872},
    {"id":"BV1jfsxedEfY","title":"熙南里私房菜探店","author":"韩小闹_","views":3810},
  ],
  "nanjing-museum": [
    {"id":"BV1cd4y1Q7Qv","title":"从十八件藏品认识南博","author":"寻宝队长SIGMA","views":491677},
  ],
  "presidential-palace": [
    {"id":"BV1R45QzdEvd","title":"总统府参观现场与客流","author":"大海去旅行","views":76894},
    {"id":"BV1Ai4y167Aw","title":"第一视角漫游总统府","author":"楚狂-漫游中国","views":39451},
  ],
  "six-dynasties": [
    {"id":"BV1Nt4y167fu","title":"六朝博物馆展厅巡礼","author":"旅行导游家","views":13265},
    {"id":"BV1Vv4y1M7Zi","title":"从城墙遗迹看六朝古都","author":"赤城青木","views":2665},
  ],
  "imperial-examination": [
    {"id":"BV1BLoNY4EAR","title":"号舍里的一场科举考试","author":"南京蛙姐","views":74106},
  ],
  "jiming-temple": [
    {"id":"BV13xPPzdEA8","title":"鸡鸣寺路与玄武湖的春日樱花","author":"黑镜头里的风景","views":8955},
  ],
  "yihe-road": [
    {"id":"BV1Tu411y7Qh","title":"看颐和路街区和近代建筑","author":"腊冬严寒","views":3209},
  ],
  "xiaoxihu": [
    {"id":"BV1yX4y137ZW","title":"胶片镜头里的小西湖街区","author":"小朋友好我是陈老shi","views":1154},
  ],
  "yuyuan": [
    {"id":"BV1u4411B7Kz","title":"《江南文脉》园林篇 · 南京愚园","author":"七月的清兵卫","views":30519,"part":6},
  ],
  "hongshan-zoo": [
    {"id":"BV1LxWCzZEVV","title":"走进红山动物园","author":"摸鱼事务所","views":1089419},
    {"id":"BV1iM411T7Wt","title":"红山动物园的游览顺序","author":"creamAriii","views":57547},
  ],
  "chaotian-palace": [
    {"id":"BV16x421S7Qa","title":"棂星门前的石滑梯与童年记忆","author":"竹园琴语","views":861},
    {"id":"BV1Lv42117do","title":"雪后的朝天宫建筑群","author":"sy1818","views":393},
  ],
  "citywall-museum": [
    {"id":"BV1RH4y1w75j","title":"南京周末游记里的城墙博物馆","author":"奇迹阿酸","views":38730},
  ],
  "baoen-temple": [
    {"id":"BV1Zb41127Ey","title":"琉璃塔的营建历史","author":"-五月的天-","views":46161},
    {"id":"BV1e3411W7fn","title":"步行探访大报恩寺遗址公园","author":"楚狂-漫游中国","views":27140},
  ],
  "niushoushan": [
    {"id":"BV1ZiG1zzEs3","title":"牛首山与佛顶宫内部探访","author":"南京张小品","views":55131},
    {"id":"BV127HjzhEqB","title":"一镜到底看牛首山动线","author":"顿雨房东小哥哥","views":3250},
  ],
  "qixia-mountain": [
    {"id":"BV1eaq9Y3EGs","title":"三次实地踏访后的栖霞山攻略","author":"漫游南京","views":9049},
  ],
  "mochouhu": [
    {"id":"BV1AM4y1f7T6","title":"莫愁湖公园观鸟记录","author":"贝塔司曼","views":488},
  ],
  "stone-city": [
    {"id":"BV12t4y1x7Ju","title":"南京为何又叫石头城","author":"翔仔说南京","views":4168},
  ],
  "yuzui": [
    {"id":"BV1EY411W773","title":"从鱼嘴出发的滨江骑行","author":"Sammybluee","views":13413},
    {"id":"BV1US4y1d7UE","title":"江岸、灯塔和公园步行路线","author":"Five-ha","views":5685},
  ],
  "nanjing-memorial": [
    {"id":"BV1tC4y1779Z","title":"纪录片《铭记》","author":"江苏共青团","views":415150},
    {"id":"BV16LcFedEwH","title":"云游纪念馆 · 建馆缘由","author":"闲看蜜蜂由蜜意","views":88},
  ],
};
