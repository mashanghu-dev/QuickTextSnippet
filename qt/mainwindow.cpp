#include "mainwindow.h"
#include <QApplication>
#include <QClipboard>
#include <QStatusBar>
#include <QThread>
#include <QScrollArea>
#include <QFrame>
#include <QStyle>
#include <Windows.h>

static HWND g_lastTargetHwnd = nullptr;

static void CALLBACK WinEventProc(HWINEVENTHOOK, DWORD event, HWND hwnd,
                                  LONG, LONG, DWORD, DWORD)
{
    if (event == EVENT_SYSTEM_FOREGROUND && hwnd)
    {
        DWORD pid = 0;
        GetWindowThreadProcessId(hwnd, &pid);
        if (pid != GetCurrentProcessId() && IsWindowVisible(hwnd))
        {
            g_lastTargetHwnd = hwnd;
        }
    }
}

/* ================= FlowLayout 实现 ================= */

FlowLayout::FlowLayout(QWidget *parent, int hSpacing, int vSpacing)
    : QLayout(parent), m_hSpace(hSpacing), m_vSpace(vSpacing)
{
    setContentsMargins(0, 0, 0, 0);
}

FlowLayout::~FlowLayout()
{
    QLayoutItem *item;
    while ((item = takeAt(0)))
        delete item;
}

void FlowLayout::addItem(QLayoutItem *item)
{
    itemList.append(item);
}

int FlowLayout::horizontalSpacing() const
{
    return m_hSpace >= 0 ? m_hSpace : 6;
}

int FlowLayout::verticalSpacing() const
{
    return m_vSpace >= 0 ? m_vSpace : 6;
}

Qt::Orientations FlowLayout::expandingDirections() const
{
    return {};
}

bool FlowLayout::hasHeightForWidth() const
{
    return true;
}

int FlowLayout::heightForWidth(int width) const
{
    return doLayout(QRect(0, 0, width, 0), true);
}

int FlowLayout::count() const
{
    return itemList.size();
}

QLayoutItem *FlowLayout::itemAt(int index) const
{
    return itemList.value(index);
}

QLayoutItem *FlowLayout::takeAt(int index)
{
    if (index >= 0 && index < itemList.size())
        return itemList.takeAt(index);
    return nullptr;
}

QSize FlowLayout::minimumSize() const
{
    QSize size;
    for (const QLayoutItem *item : itemList)
        size = size.expandedTo(item->minimumSize());

    const QMargins margins = contentsMargins();
    size += QSize(margins.left() + margins.right(), margins.top() + margins.bottom());
    return size;
}

void FlowLayout::setGeometry(const QRect &rect)
{
    QLayout::setGeometry(rect);
    doLayout(rect, false);
}

QSize FlowLayout::sizeHint() const
{
    return minimumSize();
}

int FlowLayout::doLayout(const QRect &rect, bool testOnly) const
{
    int left, top, right, bottom;
    getContentsMargins(&left, &top, &right, &bottom);
    QRect effectiveRect = rect.adjusted(+left, +top, -right, -bottom);

    int x = effectiveRect.x();
    int y = effectiveRect.y();
    int lineHeight = 0;

    for (QLayoutItem *item : itemList)
    {
        QWidget *wid = item->widget();
        int spaceX = horizontalSpacing();
        int spaceY = verticalSpacing();

        if (spaceX == -1 && wid)
            spaceX = wid->style()->layoutSpacing(QSizePolicy::PushButton, QSizePolicy::PushButton, Qt::Horizontal);
        if (spaceY == -1 && wid)
            spaceY = wid->style()->layoutSpacing(QSizePolicy::PushButton, QSizePolicy::PushButton, Qt::Vertical);

        int nextX = x + item->sizeHint().width() + spaceX;
        if (nextX - spaceX > effectiveRect.right() && lineHeight > 0)
        {
            x = effectiveRect.x();
            y = y + lineHeight + spaceY;
            nextX = x + item->sizeHint().width() + spaceX;
            lineHeight = 0;
        }

        if (!testOnly)
            item->setGeometry(QRect(QPoint(x, y), item->sizeHint()));

        x = nextX;
        lineHeight = qMax(lineHeight, item->sizeHint().height());
    }

    return y + lineHeight - rect.y() + bottom;
}

/* ================= MainWindow ================= */

MainWindow::MainWindow(QWidget *parent)
    : QMainWindow(parent)
{
    this->setWindowTitle("快捷文本模板库");
    this->resize(860, 240);
    this->setMinimumWidth(640);

    SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND,
                    nullptr, WinEventProc, 0, 0, WINEVENT_OUTOFCONTEXT);

    m_tagMap["叙事合理性问题"] = {"空间关系不连续", "主体状态/事件不连续", "分镜/运镜/转场不合理"};
    m_tagMap["参考对齐问题"] = {"参考绑定不一致", "参考理解错误", "参考/复刻范围不符"};
    m_tagMap["表现生动性/完整性问题"] = {"动作呆板/交互失真"};
    m_tagMap["主体结构问题"] = {"主体结构崩坏"};
    m_tagMap["视觉质量问题"] = {"构图不佳、色彩／光影不佳、画面质感不佳"};
    m_tagMap["音频质量问题"] = {"破音／杂音", "无声音／声音缺失", "唇音不同步"};
    m_tagMap["其他问题"] = {"视觉瑕疵/运动崩坏", "安全合规", "UP问题"};

    QWidget *central = new QWidget(this);
    central->setObjectName("centralRoot");
    central->setStyleSheet("QWidget#centralRoot { background: #ffffff; }");

    QVBoxLayout *mainLay = new QVBoxLayout(central);
    mainLay->setContentsMargins(0, 0, 0, 0);
    mainLay->setSpacing(0);

    // 顶部栏
    QWidget *topBar = new QWidget(central);
    topBar->setStyleSheet(
        "QWidget { background: #ffffff; border-bottom: 1px dashed #eeeeee; }"
        );
    QHBoxLayout *topLay = new QHBoxLayout(topBar);
    topLay->setContentsMargins(12, 7, 12, 7);
    topLay->setSpacing(8);

    QLabel *titleLbl = new QLabel("快捷文本模板库", topBar);
    titleLbl->setStyleSheet("font-size: 13px; font-weight: 600; color: #333333; border: none;");
    topLay->addWidget(titleLbl);

    QLabel *levelTitle = new QLabel("【程度】", topBar);
    levelTitle->setStyleSheet(
        "font-size: 12px; color: #8c8c8c; border: none; "
        "margin-left: 8px; padding-left: 10px; border-left: 1px solid #eeeeee;"
        );
    topLay->addWidget(levelTitle);

    QString levelBtnStyle =
        "QPushButton {"
        "  padding: 2px 10px; font-size: 12px; border-radius: 6px;"
        "  border: 1px solid #d9d9d9; background: #ffffff; color: #333333;"
        "}"
        "QPushButton:hover { color: #1677ff; border-color: #1677ff; background: #f0f7ff; }"
        "QPushButton:focus { outline: none; }";

    QPushButton *btnMid = new QPushButton("中等", topBar);
    btnMid->setFocusPolicy(Qt::NoFocus);
    btnMid->setCursor(Qt::PointingHandCursor);
    btnMid->setStyleSheet(levelBtnStyle);

    QPushButton *btnSerious = new QPushButton("严重", topBar);
    btnSerious->setFocusPolicy(Qt::NoFocus);
    btnSerious->setCursor(Qt::PointingHandCursor);
    btnSerious->setStyleSheet(levelBtnStyle);

    topLay->addWidget(btnMid);
    topLay->addWidget(btnSerious);
    topLay->addStretch();

    mainLay->addWidget(topBar);

    // 标签流式区域
    QScrollArea *scroll = new QScrollArea(central);
    scroll->setWidgetResizable(true);
    scroll->setFrameShape(QFrame::NoFrame);
    scroll->setStyleSheet("QScrollArea { background: #ffffff; border: none; }");

    QWidget *tagContainer = new QWidget(scroll);
    tagContainer->setStyleSheet("background: #ffffff;");

    FlowLayout *flow = new FlowLayout(tagContainer, 12, 8);
    flow->setContentsMargins(12, 10, 12, 10);

    // 独立特殊标签
    QPushButton *btnSpecial = new QPushButton("小语种无法核对，整题跳过", tagContainer);
    btnSpecial->setFocusPolicy(Qt::NoFocus);
    btnSpecial->setCursor(Qt::PointingHandCursor);
    btnSpecial->setStyleSheet(
        "QPushButton {"
        "  border: 1px solid #ffd591; background: #fffbe6; color: #d46b08;"
        "  font-size: 12px; font-weight: 600; padding: 3px 8px; border-radius: 4px;"
        "}"
        "QPushButton:hover { color: #ad4e00; border-color: #ffa940; background: #fff1b8; }"
        );
    flow->addWidget(btnSpecial);
    connect(btnSpecial, &QPushButton::clicked, this, [this]() {
        onSpecialClicked();
    });

    // 一级 + 二级标签组
    for (auto it = m_tagMap.constBegin(); it != m_tagMap.constEnd(); ++it)
    {
        flow->addWidget(createTagGroup(it.key(), it.value()));
    }

    scroll->setWidget(tagContainer);
    mainLay->addWidget(scroll, 1);

    this->setCentralWidget(central);

    connect(btnMid, &QPushButton::clicked, this, [this]() {
        onLevelClicked("中等");
    });
    connect(btnSerious, &QPushButton::clicked, this, [this]() {
        onLevelClicked("严重");
    });

    statusBar()->hide();
    forceTopMost();
}

MainWindow::~MainWindow()
{
}

QWidget* MainWindow::createTagGroup(const QString &first, const QStringList &subs)
{
    QWidget *group = new QWidget();
    group->setStyleSheet("background: transparent;");

    QHBoxLayout *lay = new QHBoxLayout(group);
    lay->setContentsMargins(0, 0, 0, 0);
    lay->setSpacing(2);

    QPushButton *firstBtn = makeFirstButton(first);
    lay->addWidget(firstBtn);

    QLabel *leftParen = new QLabel("(", group);
    leftParen->setStyleSheet("color: #bfbfbf; font-size: 12px;");
    lay->addWidget(leftParen);

    for (int i = 0; i < subs.size(); ++i)
    {
        if (i > 0)
        {
            QLabel *sep = new QLabel("|", group);
            sep->setStyleSheet("color: #d9d9d9; font-size: 11px; margin: 0 2px;");
            lay->addWidget(sep);
        }

        QPushButton *secondBtn = makeSecondButton(first, subs[i]);
        lay->addWidget(secondBtn);
    }

    QLabel *rightParen = new QLabel(")", group);
    rightParen->setStyleSheet("color: #bfbfbf; font-size: 12px;");
    lay->addWidget(rightParen);

    return group;
}

QPushButton* MainWindow::makeFirstButton(const QString &first)
{
    QPushButton *btn = new QPushButton(first);
    btn->setFocusPolicy(Qt::NoFocus);
    btn->setCursor(Qt::PointingHandCursor);
    btn->setStyleSheet(
        "QPushButton {"
        "  border: 1px solid transparent; background: #f5f5f5; color: #333333;"
        "  font-size: 12px; font-weight: 600; padding: 2px 6px; border-radius: 4px;"
        "}"
        "QPushButton:hover { color: #1677ff; background: #e6f4ff; }"
        );

    connect(btn, &QPushButton::clicked, this, [this, first]() {
        onFirstClicked(first);
    });

    return btn;
}

QPushButton* MainWindow::makeSecondButton(const QString &first, const QString &second)
{
    QPushButton *btn = new QPushButton(second);
    btn->setFocusPolicy(Qt::NoFocus);
    btn->setCursor(Qt::PointingHandCursor);
    btn->setStyleSheet(
        "QPushButton {"
        "  border: none; background: transparent; color: #555555;"
        "  font-size: 12px; padding: 1px 3px; border-radius: 4px;"
        "}"
        "QPushButton:hover { color: #1677ff; background: #f0f7ff; }"
        );

    connect(btn, &QPushButton::clicked, this, [this, first, second]() {
        onSecondClicked(first, second);
    });

    return btn;
}

void MainWindow::resetButtonStates()
{
    for (QPushButton *b : findChildren<QPushButton*>())
    {
        b->setEnabled(true);
        b->setDown(false);
    }
}

void MainWindow::onFirstClicked(const QString &first)
{
    resetButtonStates();
    m_lastSentFirst = first;
    // 一级标签直接输入，不加换行、不加额外格式
    autoSendText(first);
}

void MainWindow::onSecondClicked(const QString &first, const QString &second)
{
    resetButtonStates();

    QString text;
    if (m_lastSentFirst != first)
    {
        // 当前还没发过该一级标签，补上“一级-二级”
        text = QString("%1-%2").arg(first, second);
        m_lastSentFirst = first;
    }
    else
    {
        // 已发过该一级标签，只补“-二级”
        text = QString("-%1").arg(second);
    }

    autoSendText(text);
}

void MainWindow::onLevelClicked(const QString &level)
{
    // 全角括号 + 英文冒号
    autoSendText(QString("（%1）:").arg(level));
}

void MainWindow::onSpecialClicked()
{
    resetButtonStates();
    const QString text = "小语种无法核对，整题跳过";
    m_lastSentFirst = text;
    autoSendText(text);
}

void MainWindow::showEvent(QShowEvent *event)
{
    QMainWindow::showEvent(event);
    forceTopMost();
}

void MainWindow::forceTopMost()
{
    HWND hwnd = reinterpret_cast<HWND>(this->winId());
    SetWindowPos(hwnd,
                 HWND_TOPMOST,
                 0, 0, 0, 0,
                 SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
}

void MainWindow::autoSendText(const QString &txt)
{
    QApplication::clipboard()->setText(txt);
    QApplication::processEvents();

    HWND self = reinterpret_cast<HWND>(this->winId());
    HWND target = g_lastTargetHwnd;

    if (!target || !IsWindow(target) || target == self)
    {
        target = GetForegroundWindow();
        if (target == self) target = nullptr;
    }

    if (!target)
    {
        HWND h = GetWindow(self, GW_HWNDNEXT);
        while (h)
        {
            DWORD pid = 0;
            GetWindowThreadProcessId(h, &pid);
            if (pid != GetCurrentProcessId() && IsWindowVisible(h) && !IsIconic(h))
            {
                target = h;
                break;
            }
            h = GetWindow(h, GW_HWNDNEXT);
        }
    }

    if (target && target != self)
    {
        keybd_event(VK_MENU, 0, 0, 0);
        keybd_event(VK_MENU, 0, KEYEVENTF_KEYUP, 0);
        SetForegroundWindow(target);
        QThread::msleep(60);
    }

    INPUT inputs[4] = {};
    ZeroMemory(inputs, sizeof(inputs));

    inputs[0].type = INPUT_KEYBOARD;
    inputs[0].ki.wVk = VK_CONTROL;

    inputs[1].type = INPUT_KEYBOARD;
    inputs[1].ki.wVk = 'V';

    inputs[2].type = INPUT_KEYBOARD;
    inputs[2].ki.wVk = 'V';
    inputs[2].ki.dwFlags = KEYEVENTF_KEYUP;

    inputs[3].type = INPUT_KEYBOARD;
    inputs[3].ki.wVk = VK_CONTROL;
    inputs[3].ki.dwFlags = KEYEVENTF_KEYUP;

    SendInput(ARRAYSIZE(inputs), inputs, sizeof(INPUT));
}
