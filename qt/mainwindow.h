#ifndef MAINWINDOW_H
#define MAINWINDOW_H

#include <QMainWindow>
#include <QPushButton>
#include <QLabel>
#include <QVBoxLayout>
#include <QHBoxLayout>
#include <QLayout>
#include <QWidget>
#include <QMap>
#include <QStringList>
#include <QList>
#include <QRect>
#include <QSize>
#include <QShowEvent>

// 自动换行的横向流式布局
class FlowLayout : public QLayout
{
public:
    explicit FlowLayout(QWidget *parent = nullptr, int hSpacing = 12, int vSpacing = 6);
    ~FlowLayout() override;

    void addItem(QLayoutItem *item) override;
    int horizontalSpacing() const;
    int verticalSpacing() const;
    Qt::Orientations expandingDirections() const override;
    bool hasHeightForWidth() const override;
    int heightForWidth(int) const override;
    int count() const override;
    QLayoutItem *itemAt(int index) const override;
    QSize minimumSize() const override;
    void setGeometry(const QRect &rect) override;
    QSize sizeHint() const override;
    QLayoutItem *takeAt(int index) override;

private:
    int doLayout(const QRect &rect, bool testOnly) const;
    QList<QLayoutItem *> itemList;
    int m_hSpace;
    int m_vSpace;
};

class MainWindow : public QMainWindow
{
    Q_OBJECT
public:
    MainWindow(QWidget *parent = nullptr);
    ~MainWindow();

    void forceTopMost();
    void autoSendText(const QString &txt);

protected:
    void showEvent(QShowEvent *event) override;

private:
    QMap<QString, QStringList> m_tagMap;
    QString m_lastSentFirst;

    QWidget* createTagGroup(const QString &first, const QStringList &subs);
    QPushButton* makeFirstButton(const QString &first);
    QPushButton* makeSecondButton(const QString &first, const QString &second);
    void resetButtonStates();

    void onFirstClicked(const QString &first);
    void onSecondClicked(const QString &first, const QString &second);
    void onLevelClicked(const QString &level);
    void onSpecialClicked();
};

#endif // MAINWINDOW_H
