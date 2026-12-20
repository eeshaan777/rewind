#include <array>
#include <iostream>

int main() {
    std::array<int, 5> sums{};
    int total = 0;
    for (int i = 0; i < 5; ++i) {
        int value = 0;
        if (!(std::cin >> value))
            return 1;
        total += value;
        sums[i] = total;
    }
    std::cout << "Sum = " << total << '\n';
    return 0;
}
