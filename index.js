const { 
    Client, 
    GatewayIntentBits, 
    EmbedBuilder, 
    ActionRowBuilder, 
    ButtonBuilder, 
    ButtonStyle,
    PermissionFlagsBits,
    ChannelType
} = require('discord.js');
const fs = require('fs');
const path = require('path');


const config = {
    token: '',
    guildId: '1422354295033954449',
    waitingRoomId: '1422354296174809114', // روم الانتظار
    doneRoomId: '1422354296174809115', // روم تم الخدمة
    panelChannelId: '1422354296174809111', // قناة عرض اللوحة
    supportRooms: [
        '1423627095715745792',
        '1423627252435783730',
        '1423627287039049839',
        // أضف حتى 10 رومات
    ],
    adminRoleId: '1422388702226944141', // رتبة الإدارة
    supportRoleId: '1422388736758648935', // رتبة السبورت
    ownerId: '1089543926475661472' // معرف المالك
};


const DATA_FILE = path.join(__dirname, 'points.json');

class PointsManager {
    constructor() {
        this.data = this.loadData();
    }

    loadData() {
        try {
            if (fs.existsSync(DATA_FILE)) {
                return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
            }
        } catch (error) {
            console.error('خطأ في تحميل البيانات:', error);
        }
        return {};
    }

    saveData() {
        try {
            fs.writeFileSync(DATA_FILE, JSON.stringify(this.data, null, 2));
        } catch (error) {
            console.error('خطأ في حفظ البيانات:', error);
        }
    }

    addPoint(userId) {
        if (!this.data[userId]) {
            this.data[userId] = 0;
        }
        this.data[userId]++;
        this.saveData();
    }

    getPoints(userId) {
        return this.data[userId] || 0;
    }

    getAllPoints() {
        return Object.entries(this.data)
            .sort((a, b) => b[1] - a[1])
            .map(([userId, points]) => ({ userId, points }));
    }

    resetPoints() {
        this.data = {};
        this.saveData();
    }
}

const pointsManager = new PointsManager();


const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildVoiceStates,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages
    ]
});


const activeSupport = new Map(); // تتبع من يخدم من


client.once('ready', () => {
    console.log(`✅ البوت جاهز: ${client.user.tag}`);
    createControlPanel();
});


async function createControlPanel() {
    try {
        const guild = client.guilds.cache.get(config.guildId);
        const channel = guild.channels.cache.get(config.panelChannelId);

        if (!channel) {
            console.error('❌ قناة اللوحة غير موجودة');
            return;
        }


        const messages = await channel.messages.fetch({ limit: 10 });
        await channel.bulkDelete(messages).catch(() => {});


        const embed = new EmbedBuilder()
            .setTitle('🎯 لوحة تحكم نظام الدعم الفني')
            .setDescription('استخدم الأزرار أدناه لإدارة النقاط')
            .setColor('#00ff00')
            .setTimestamp();


        const row1 = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('view_my_points')
                    .setLabel('📊 عرض نقاطي')
                    .setStyle(ButtonStyle.Primary),
                new ButtonBuilder()
                    .setCustomId('view_all_points')
                    .setLabel('🏆 عرض المتصدرين')
                    .setStyle(ButtonStyle.Success)
            );

        const row2 = new ActionRowBuilder()
            .addComponents(
                new ButtonBuilder()
                    .setCustomId('reset_points_admin')
                    .setLabel('🔄 تصفير النقاط (إدارة)')
                    .setStyle(ButtonStyle.Danger),
                new ButtonBuilder()
                    .setCustomId('reset_points_owner')
                    .setLabel('⚠️ تصفير النقاط (مالك)')
                    .setStyle(ButtonStyle.Danger)
            );

        await channel.send({ embeds: [embed], components: [row1, row2] });
    } catch (error) {
        console.error('خطأ في إنشاء اللوحة:', error);
    }
}


client.on('interactionCreate', async (interaction) => {
    if (!interaction.isButton()) return;

    const { customId, member, user } = interaction;

    try {
        
        if (customId === 'view_my_points') {
            const points = pointsManager.getPoints(user.id);
            const embed = new EmbedBuilder()
                .setTitle('📊 نقاطك')
                .setDescription(`لديك **${points}** نقطة`)
                .setColor('#0099ff')
                .setTimestamp();

            await interaction.reply({ embeds: [embed], ephemeral: true });
        }

        
        else if (customId === 'view_all_points') {
            const allPoints = pointsManager.getAllPoints();
            
            if (allPoints.length === 0) {
                return interaction.reply({ content: '❌ لا توجد نقاط حالياً', ephemeral: true });
            }

            const guild = interaction.guild;
            let description = '';

            for (let i = 0; i < Math.min(10, allPoints.length); i++) {
                const { userId, points } = allPoints[i];
                const member = await guild.members.fetch(userId).catch(() => null);
                const username = member ? member.user.username : 'مستخدم غير معروف';
                const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : '🔹';
                description += `${medal} **${username}**: ${points} نقطة\n`;
            }

            const embed = new EmbedBuilder()
                .setTitle('🏆 المتصدرين')
                .setDescription(description)
                .setColor('#ffd700')
                .setTimestamp();

            await interaction.reply({ embeds: [embed], ephemeral: true });
        }


        else if (customId === 'reset_points_admin') {
            if (!member.roles.cache.has(config.adminRoleId) && member.id !== config.ownerId) {
                return interaction.reply({ content: '❌ ليس لديك صلاحية', ephemeral: true });
            }

            pointsManager.resetPoints();
            await interaction.reply({ content: '✅ تم تصفير جميع النقاط', ephemeral: true });
        }


        else if (customId === 'reset_points_owner') {
            if (member.id !== config.ownerId) {
                return interaction.reply({ content: '❌ هذا الزر للمالك فقط', ephemeral: true });
            }

            pointsManager.resetPoints();
            await interaction.reply({ content: '✅ تم تصفير جميع النقاط', ephemeral: true });
        }

    } catch (error) {
        console.error('خطأ في التعامل مع الزر:', error);
        await interaction.reply({ content: '❌ حدث خطأ', ephemeral: true }).catch(() => {});
    }
});


client.on('voiceStateUpdate', async (oldState, newState) => {
    const guild = newState.guild;


    if (newState.channelId === config.waitingRoomId && oldState.channelId !== config.waitingRoomId) {
        await handleWaitingRoomJoin(newState.member);
    }


    if (newState.channelId === config.doneRoomId && oldState.channelId !== config.doneRoomId) {
        await handleDoneRoom(newState.member, oldState.channelId);
    }


    if (config.supportRooms.includes(oldState.channelId) || config.supportRooms.includes(newState.channelId)) {
        checkWaitingRoom(guild);
    }
});


async function handleWaitingRoomJoin(member) {
    const guild = member.guild;
    const waitingChannel = guild.channels.cache.get(config.waitingRoomId);
    
    if (!waitingChannel) return;


    await new Promise(resolve => setTimeout(resolve, 1000));


    const availableRoom = await findAvailableSupport(guild);

    if (availableRoom) {
        try {
            await member.voice.setChannel(availableRoom.channel);
            activeSupport.set(member.id, availableRoom.supportMember.id);
            console.log(`✅ تم نقل ${member.user.tag} إلى ${availableRoom.channel.name}`);
        } catch (error) {
            console.error('خطأ في النقل:', error);
        }
    }
}


async function findAvailableSupport(guild) {
    for (const roomId of config.supportRooms) {
        const channel = guild.channels.cache.get(roomId);
        if (!channel || channel.type !== ChannelType.GuildVoice) continue;

        const members = Array.from(channel.members.values());


        if (members.length === 1) {
            const supportMember = members[0];
            

            if (!supportMember.roles.cache.has(config.supportRoleId)) continue;

            
            if (supportMember.voice.mute || supportMember.voice.deaf || supportMember.voice.selfMute || supportMember.voice.selfDeaf) {
                continue;
            }

            return { channel, supportMember };
        }
    }

    return null;
}


async function checkWaitingRoom(guild) {
    const waitingChannel = guild.channels.cache.get(config.waitingRoomId);
    if (!waitingChannel) return;

    const waitingMembers = Array.from(waitingChannel.members.values());

    for (const member of waitingMembers) {

        if (member.user.bot) continue;

        const availableRoom = await findAvailableSupport(guild);
        if (availableRoom) {
            try {
                await member.voice.setChannel(availableRoom.channel);
                activeSupport.set(member.id, availableRoom.supportMember.id);
                console.log(`✅ تم نقل ${member.user.tag} إلى ${availableRoom.channel.name}`);
                await new Promise(resolve => setTimeout(resolve, 500));
            } catch (error) {
                console.error('خطأ في النقل:', error);
            }
        }
    }
}


async function handleDoneRoom(member, previousChannelId) {

    if (!config.supportRooms.includes(previousChannelId)) return;

    const supportId = activeSupport.get(member.id);

    if (supportId) {

        pointsManager.addPoint(supportId);


        try {
            const embed = new EmbedBuilder()
                .setTitle('✅ شكراً لك!')
                .setDescription('تم خدمتك بنجاح. نتمنى أن نكون قد ساعدناك!')
                .setColor('#00ff00')
                .setTimestamp();

            await member.send({ embeds: [embed] });
        } catch (error) {
            console.error('لا يمكن إرسال رسالة خاصة:', error);
        }


        activeSupport.delete(member.id);

        console.log(`✅ تمت إضافة نقطة للسبورت ${supportId}`);
    }
}


client.login(config.token);

console.log('🚀 جاري تشغيل البوت...');